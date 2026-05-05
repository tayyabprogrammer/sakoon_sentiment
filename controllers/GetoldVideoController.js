import Video from "../models/Video.js";

export const getVideos = async (req, res) => {
  try {
    const videos = await Video.find({});
    const links = videos.map(v => v.url);
    
    res.json({
      total: links.length,
      links: links
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};