import fs from 'fs';
import path from 'path';

export const ensureFolder = (folderPath) => {
    if (!fs.existsSync(folderPath)) {
        fs.mkdirSync(folderPath, { recursive: true });
        console.log(`📁 Folder created: ${folderPath}`);
    }
    return folderPath;
};

export const getDownloadFolder = (username) => {
    const baseDir = path.join(process.cwd(), 'downloads');
    const userDir = path.join(baseDir, username);
    ensureFolder(userDir);
    return userDir;
};