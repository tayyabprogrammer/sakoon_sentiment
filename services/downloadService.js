import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { getDownloadFolder } from '../utils/createFolder.js';

export const downloadTikTok = async (url, username) => {
    console.log("--- Fixing Audio Issues (Node.js) ---");
    
    try {
        const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`;
        const response = await axios.get(apiUrl);
        const data = response.data;

        if (data.code === 0) {
            // Priority: hdplay (HD with Sound) -> play (Standard) -> wmplay (With Watermark but has Sound)
            const videoUrl = data.data.hdplay || data.data.play || data.data.wmplay;
            
            console.log("Audio-enabled Video URL secured! Downloading...");

            const userFolder = getDownloadFolder(username);
            const videoFileName = `${data.data.id || Date.now()}_video.mp4`;
            const videoPath = path.join(userFolder, videoFileName);

            const videoResponse = await axios({
                url: videoUrl,
                method: 'GET',
                responseType: 'stream'
            });

            const writer = fs.createWriteStream(videoPath);
            videoResponse.data.pipe(writer);

            return new Promise((resolve, reject) => {
                writer.on('finish', () => {
                    console.log("\n--- MISSION SUCCESSFUL (WITH SOUND)! ---");
                    console.log(`File: ${videoPath}`);
                    resolve({
                        videoPath: videoPath,
                        videoInfo: data.data,
                        username: username
                    });
                });
                writer.on('error', reject);
            });
        } else {
            throw new Error(data.msg);
        }

    } catch (error) {
        console.error("Technical Fault: ", error.message);
        throw error;
    }
};