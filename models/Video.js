import mongoose from 'mongoose';

const videoSchema = new mongoose.Schema({
    url: String,
    videoId: String,
    profile: String,
    description: String,
    hashtags: Array,
    likes: String,
    comments: String,
    shares: String,
    author: String,
    scrapedAt: Date,
    createdAt: Date,
    updatedAt: Date
});

export default mongoose.model('Video', videoSchema);