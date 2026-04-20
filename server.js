const express = require('express');
const axios = require('axios');
const https = require('https');
const fs = require('fs');
const path = require('path');

require('events').EventEmitter.defaultMaxListeners = 0;
process.setMaxListeners(0);

const app = express();
app.use(express.json());
app.use(express.static('public')); 

let blocklist = new Set();
try {
    const blocklistPath = path.join(__dirname, 'blocklist.txt');
    if (fs.existsSync(blocklistPath)) {
        const fileData = fs.readFileSync(blocklistPath, 'utf8');
        const rawIds = fileData.match(/\d+/g) || [];
        blocklist = new Set(rawIds);
        console.log(`[SYSTEM] Safely extracted and loaded ${blocklist.size} blocked IDs from blocklist.txt`);
    } else {
        fs.writeFileSync(blocklistPath, '"12345678",\n"87654321",\n');
        console.log('[SYSTEM] Created a new blocklist.txt file.');
    }
} catch (e) {
    console.error("[ERROR] Could not read blocklist.txt", e);
}

const delay = ms => new Promise(res => setTimeout(res, ms));

const httpsAgent = new https.Agent({
    keepAlive: true,
    maxSockets: Infinity, 
    rejectUnauthorized: false
});

const robloxClient = axios.create({
    httpsAgent: httpsAgent,
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
});

async function getCsrfToken(cookie) {
    try {
        await robloxClient.post('https://auth.roblox.com/v2/logout', {}, {
            headers: { 'Cookie': `.ROBLOSECURITY=${cookie}` }
        });
    } catch (error) {
        return error.response ? error.response.headers['x-csrf-token'] : null;
    }
}

app.get('/api/blocklist', (req, res) => {
    res.json({ ids: Array.from(blocklist) });
});

app.get('/api/requests/ids', async (req, res) => {
    const cookie = req.headers['roblox-cookie'];
    if (!cookie) return res.status(401).json({ error: "Unauthorized" });

    try {
        let allRequests = [];
        let cursor = "";
        let consecutiveBlockedPages = 0;
        
        while (true) {
            // Fetch newest first
            const url = `https://friends.roblox.com/v1/my/friends/requests?limit=100&sortOrder=Desc${cursor ? `&cursor=${cursor}` : ''}`;
            const reqs = await robloxClient.get(url, { headers: { 'Cookie': `.ROBLOSECURITY=${cookie}` } });
            
            const fetchedData = reqs.data.data;
            allRequests.push(...fetchedData);
            
            // SMART-STOP ALGORITHM
            const unblockedOnThisPage = fetchedData.filter(u => !blocklist.has(String(u.id)));
            if (unblockedOnThisPage.length === 0 && fetchedData.length > 0) {
                consecutiveBlockedPages++;
                // If 2 full pages are nothing but blocked bots, stop fetching to save massive time
                if (consecutiveBlockedPages >= 2) {
                    console.log("[SYSTEM] Smart-Stop triggered. Skipping older blacklisted requests.");
                    break;
                }
            } else {
                consecutiveBlockedPages = 0; 
            }
            
            if (reqs.data.nextPageCursor) {
                cursor = reqs.data.nextPageCursor;
                await delay(150); 
            } else {
                break; 
            }
        }

        const filteredIds = allRequests.filter(u => !blocklist.has(String(u.id))).map(u => u.id);
        res.json(filteredIds);
    } catch (err) {
        res.status(500).json({ error: "Roblox Connection Blocked. Rate limit hit." });
    }
});

app.post('/api/requests/details', async (req, res) => {
    const { userIds } = req.body; 
    if (!userIds || userIds.length === 0) return res.json([]);

    try {
        const [pfps, userDetails] = await Promise.all([
            robloxClient.get(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userIds.join(',')}&size=150x150&format=Png&isCircular=true`),
            robloxClient.post(`https://users.roblox.com/v1/users`, { userIds, excludeBannedUsers: false })
        ]);

        const finalData = userIds.map(id => {
            const pfpData = pfps.data.data.find(p => p.targetId === id);
            const detailData = userDetails.data.data.find(d => d.id === id);
            return {
                id,
                username: detailData ? detailData.name : 'Unknown',
                displayName: detailData ? detailData.displayName : 'Unknown',
                pfp: pfpData ? pfpData.imageUrl : 'https://tr.rbxcdn.com/53eb9b17fe1432a809c73a13889b5006/150/150/AvatarHeadshot/Png'
            };
        });
        res.json(finalData);
    } catch (err) {
        res.status(500).json({ error: "Detail Rate Limit Hit" });
    }
});

app.post('/api/action', async (req, res) => {
    const { userId, action } = req.body; 
    const cookie = req.headers['roblox-cookie'];

    const csrf = await getCsrfToken(cookie);
    if (!csrf) return res.status(403).json({ success: false });
    
    try {
        await robloxClient.post(`https://friends.roblox.com/v1/users/${userId}/${action}-friend-request`, {}, {
            headers: { 'Cookie': `.ROBLOSECURITY=${cookie}`, 'x-csrf-token': csrf }
        });
        res.json({ success: true });
    } catch (err) {
        res.json({ success: false, reason: "Ghost Request" });
    }
});

app.listen(3000, () => console.log('Nexus Top Tier Server running on Port 3000'));