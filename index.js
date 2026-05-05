import express from 'express';
import connectDB from './db/db.js';
import dns from 'node:dns';
import { processPendingVideos, setupChangeStream } from './controllers/sentimentControlloer.js';
import getVideosRoutes from './routes/getVideosRoutes.js';
import sentimentRoutes from './routes/sentimentRoutes.js';
import cors from 'cors';

dns.setServers(['8.8.8.8', '8.8.4.4']);
dns.setDefaultResultOrder('ipv4first');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({
    origin: 'http://localhost:5173',
    credentials: true
}));

const PORT = 9000;

app.get('/', (req, res) => {
    res.send('Sentiment Analyzer Running');
});

app.use('/api/videos', getVideosRoutes);
app.use('/api/sentiment', sentimentRoutes);

app.listen(PORT, async () => {
    await connectDB();
    console.log(`✅ Server on http://localhost:${PORT}`);
    
    // 🔥 AUTO-PROCESSING STARTS HERE
    console.log("\n🚀 Starting auto-processing...");
    await processPendingVideos();  // Process existing videos
    setupChangeStream();           // Watch for new videos
    console.log("\n✅ Auto-processing active! Waiting for new videos...");
});