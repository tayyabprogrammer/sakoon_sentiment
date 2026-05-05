import express from 'express';
import { processAllVideos, processSingleVideo,getUserInsights } from '../controllers/sentimentControlloer.js';

const router = express.Router();

router.get('/process-all', processAllVideos);
router.get('/process-single', processSingleVideo);
router.get('/user/:username', getUserInsights);

export default router;