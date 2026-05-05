import mongoose from 'mongoose';

const sentimentAnalysisSchema = new mongoose.Schema({
    videoUrl: String,
    username: String,
    sentimentLabel: String,
    sentimentScore: Number,
    transcription: String,
    processedAt: { type: Date, default: Date.now }
});

export default mongoose.model('SentimentAnalysis', sentimentAnalysisSchema);