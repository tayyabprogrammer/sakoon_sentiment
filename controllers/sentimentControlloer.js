import { exec } from 'child_process';
import util from 'util';
import fs from 'fs';
import Video from "../models/Video.js";
import SentimentAnalysis from "../models/SentimentAnalysis.js";
import { downloadTikTok } from "../services/downloadService.js";

const execPromise = util.promisify(exec);

// ========== NEW: Reusable logic function (no response) ==========
const processSingleVideoLogic = async (video) => {
    let videoPath = null;
    
    try {
        // Check if already processed
        const existing = await SentimentAnalysis.findOne({ videoUrl: video.url });
        if (existing) {
            console.log(`⏭️ Already processed: ${video.url} (${existing.sentimentLabel})`);
            return;
        }
        
        // Download
        const { videoPath: path, username } = await downloadTikTok(video.url, video.author);
        videoPath = path;
        
        // Call Python
        console.log("🤖 Calling Python for analysis...");
        const { stdout } = await execPromise(`py transcribe.py "${videoPath}"`);
        
        // Parse sentiment
        let sentimentLabel = "NEUTRAL";
        let sentimentScore = 0.5;
        
        if (stdout.includes("POSITIVE") || stdout.includes("Positive")) {
            sentimentLabel = "POSITIVE";
            sentimentScore = 0.9;
        } else if (stdout.includes("NEGATIVE") || stdout.includes("Negative")) {
            sentimentLabel = "NEGATIVE";
            sentimentScore = 0.1;
        }
        
        // Save to DB
        const sentimentRecord = new SentimentAnalysis({
            videoUrl: video.url,
            username: video.author,
            sentimentLabel: sentimentLabel,
            sentimentScore: sentimentScore,
            transcription: stdout.substring(0, 500)
        });
        
        await sentimentRecord.save();
        console.log(`✅ Processed: ${video.url} -> ${sentimentLabel}`);
        
        // Cleanup
        await new Promise(resolve => setTimeout(resolve, 1000));
        if (fs.existsSync(videoPath)) {
            try {
                fs.unlinkSync(videoPath);
                console.log(`🗑️ Deleted: ${videoPath}`);
            } catch (e) {
                console.log(`⚠️ Could not delete: ${e.message}`);
            }
        }
        
    } catch (error) {
        console.error(`❌ Failed: ${video.url}`, error.message);
        if (videoPath && fs.existsSync(videoPath)) {
            try { fs.unlinkSync(videoPath); } catch (e) {}
        }
    }
};

// ========== NEW: Internal function for pending videos ==========
export const processPendingVideos = async () => {
    const processedVideos = await SentimentAnalysis.distinct('videoUrl');
    const pendingVideos = await Video.find({ 
        url: { $nin: processedVideos } 
    });
    
    if (pendingVideos.length === 0) {
        console.log("📭 No pending videos found");
        return;
    }
    
    console.log(`📹 Found ${pendingVideos.length} pending videos`);
    
    for (const video of pendingVideos) {
        await processSingleVideoLogic(video);
        await new Promise(resolve => setTimeout(resolve, 3000)); // Throttle
    }
    
    console.log("✅ All pending videos processed!");
};

// ========== NEW: Change Stream Setup ==========
export const setupChangeStream = () => {
    const changeStream = Video.watch();
    
    changeStream.on('change', async (change) => {
        if (change.operationType === 'insert') {
            const newVideo = change.fullDocument;
            console.log(`\n🆕 New video detected: ${newVideo.url}`);
            await processSingleVideoLogic(newVideo);
        }
    });
    
    console.log('👀 Watching for new videos...');
};

// ========== EXISTING: Single Video API (unchanged) ==========
export const processSingleVideo = async (req, res) => {
    try {
        const video = await Video.findOne({});
        
        if (!video) {
            return res.status(404).json({ error: "No video found" });
        }
        
        const existing = await SentimentAnalysis.findOne({ videoUrl: video.url });
        if (existing) {
            return res.json({ success: true, message: "Video already processed", sentiment: existing.sentimentLabel });
        }
        
        const { videoPath, username } = await downloadTikTok(video.url, video.author);
        
        console.log("Calling Python for analysis...");
        const { stdout, stderr } = await execPromise(`py transcribe.py "${videoPath}"`);
        
        let sentimentLabel = "NEUTRAL";
        let sentimentScore = 0.5;
        
        if (stdout.includes("POSITIVE") || stdout.includes("Positive")) {
            sentimentLabel = "POSITIVE";
            sentimentScore = 0.9;
        } else if (stdout.includes("NEGATIVE") || stdout.includes("Negative")) {
            sentimentLabel = "NEGATIVE";
            sentimentScore = 0.1;
        }
        
        const sentimentRecord = new SentimentAnalysis({
            videoUrl: video.url,
            username: video.author,
            sentimentLabel: sentimentLabel,
            sentimentScore: sentimentScore,
            transcription: stdout.substring(0, 500)
        });
        
        await sentimentRecord.save();
        
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        if (fs.existsSync(videoPath)) {
            try {
                fs.unlinkSync(videoPath);
                console.log(`🗑️ Deleted: ${videoPath}`);
            } catch (unlinkError) {
                console.log(`⚠️ Could not delete: ${unlinkError.message}`);
            }
        }
        
        res.json({
            success: true,
            message: "Video processed with sentiment",
            sentiment: sentimentRecord.sentimentLabel
        });
        
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ========== EXISTING: Process All Videos API (unchanged) ==========
export const processAllVideos = async (req, res) => {
    try {
        const videos = await Video.find({});
        
        console.log(`📹 Total videos to process: ${videos.length}`);
        
        let processed = 0;
        let failed = 0;
        let skipped = 0;
        
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];
            console.log(`\n--- Processing ${i + 1}/${videos.length}: ${video.url} ---`);
            
            const existingRecord = await SentimentAnalysis.findOne({ videoUrl: video.url });
            if (existingRecord) {
                console.log(`⏭️ Skipping already processed: ${video.url} (${existingRecord.sentimentLabel})`);
                skipped++;
                continue;
            }
            
            let videoPath = null;
            let retries = 2;
            
            try {
                let downloadResult = null;
                while (retries > 0) {
                    try {
                        downloadResult = await downloadTikTok(video.url, video.author);
                        break;
                    } catch (err) {
                        retries--;
                        if (retries === 0) throw err;
                        console.log(`🔄 Retry download... (${retries} left)`);
                        await new Promise(r => setTimeout(r, 5000));
                    }
                }
                
                const { videoPath: path, username } = downloadResult;
                videoPath = path;
                
                console.log("🤖 Calling Python for analysis...");
                let pythonOutput = null;
                let pyRetries = 2;
                
                while (pyRetries > 0) {
                    try {
                        const { stdout, stderr } = await execPromise(`py transcribe.py "${videoPath}"`);
                        pythonOutput = stdout;
                        break;
                    } catch (err) {
                        pyRetries--;
                        if (pyRetries === 0) throw err;
                        console.log(`🔄 Retry Python... (${pyRetries} left)`);
                        await new Promise(r => setTimeout(r, 3000));
                    }
                }
                
                console.log("✅ Python analysis complete");
                
                let sentimentLabel = "NEUTRAL";
                let sentimentScore = 0.5;
                let transcription = "";
                
                if (pythonOutput.includes("POSITIVE") || pythonOutput.includes("Positive")) {
                    sentimentLabel = "POSITIVE";
                    sentimentScore = 0.9;
                } else if (pythonOutput.includes("NEGATIVE") || pythonOutput.includes("Negative")) {
                    sentimentLabel = "NEGATIVE";
                    sentimentScore = 0.1;
                }
                
                const lines = pythonOutput.split('\n');
                for (const line of lines) {
                    if (line.includes("transcribe") || line.includes("spoken")) {
                        transcription = line;
                        break;
                    }
                }
                
                const sentimentRecord = new SentimentAnalysis({
                    videoUrl: video.url,
                    username: video.author,
                    sentimentLabel: sentimentLabel,
                    sentimentScore: sentimentScore,
                    transcription: transcription || pythonOutput.substring(0, 500)
                });
                
                await sentimentRecord.save();
                console.log(`✅ Saved sentiment for @${video.author}: ${sentimentLabel}`);
                processed++;
                
                await new Promise(resolve => setTimeout(resolve, 1000));
                
                if (fs.existsSync(videoPath)) {
                    try {
                        fs.unlinkSync(videoPath);
                        console.log(`🗑️ Deleted: ${videoPath}`);
                    } catch (unlinkError) {
                        console.log(`⚠️ Could not delete: ${unlinkError.message}`);
                    }
                }
                
            } catch (error) {
                console.error(`❌ Failed for ${video.url}:`, error.message);
                failed++;
                
                try {
                    const failedRecord = new SentimentAnalysis({
                        videoUrl: video.url,
                        username: video.author,
                        sentimentLabel: "ERROR",
                        sentimentScore: 0,
                        transcription: `Error: ${error.message}`
                    });
                    await failedRecord.save();
                } catch (saveError) {
                    console.error("Could not save error record:", saveError.message);
                }
                
                if (videoPath && fs.existsSync(videoPath)) {
                    try {
                        fs.unlinkSync(videoPath);
                    } catch (e) {
                        console.log("Cleanup error:", e.message);
                    }
                }
            }
            
            await new Promise(resolve => setTimeout(resolve, 3000));
        }
        
        res.json({
            success: true,
            message: "All videos processed successfully",
            total: videos.length,
            processed: processed,
            failed: failed,
            skipped: skipped
        });
        
    } catch (error) {
        console.error("Fatal error:", error);
        res.status(500).json({ 
            error: error.message,
            stack: error.stack 
        });
    }
};
// Get user insights by username (No authentication, direct username se)
export const getUserInsights = async (req, res) => {
    try {
        const { username } = req.params;
        
        // Saare videos fetch karo is username ke
        const videos = await SentimentAnalysis.find({ username: username });
        
        if (videos.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: "No data found for this username" 
            });
        }
        
        // Stats calculate karo
        const total = videos.length;
        const positive = videos.filter(v => v.sentimentLabel === 'POSITIVE').length;
        const negative = videos.filter(v => v.sentimentLabel === 'NEGATIVE').length;
        const neutral = videos.filter(v => v.sentimentLabel === 'NEUTRAL').length;
        
        // Recent videos (last 10)
        const recentVideos = videos
            .sort((a, b) => b.processedAt - a.processedAt)
            .slice(0, 10)
            .map(v => ({
                videoUrl: v.videoUrl,
                sentimentLabel: v.sentimentLabel,
                transcription: v.transcription?.substring(0, 200),
                analyzedAt: v.processedAt
            }));
        
        res.json({
            success: true,
            username: username,
            stats: {
                total,
                positive,
                negative,
                neutral,
                positivePercentage: ((positive / total) * 100).toFixed(1),
                negativePercentage: ((negative / total) * 100).toFixed(1)
            },
            recentVideos: recentVideos
        });
        
    } catch (error) {
        console.error("Error in getUserInsights:", error);
        res.status(500).json({ success: false, error: error.message });
    }
};