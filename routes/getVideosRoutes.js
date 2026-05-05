import express from 'express';
import { getVideos } from '../controllers/GetoldVideoController.js';

const router = express.Router();

router.get('/totalvideos', getVideos);

export default router; 