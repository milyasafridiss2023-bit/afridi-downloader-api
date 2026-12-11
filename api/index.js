const express = require('express');
const axios = require('axios');
const crypto = require('crypto'); // Random name generate karne ke liye built-in module
const app = express();

app.use(express.json());

// CORS Setup
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// 100+ Supported Websites List
const SUPPORTED_PLATFORMS = [
    "YouTube (Videos & Shorts)", "TikTok (No Watermark)", "Instagram (Reels, Stories, Posts)", "Facebook (Videos & Watch)", 
    "Twitter (X Videos)", "Snapchat Spotlight", "Pinterest (Video Pins)", "Reddit (With Audio)", "LinkedIn Videos", 
    "Vimeo", "Twitch (Clips & VODs)", "DailyMotion", "SoundCloud", "Bandcamp", "Spotify (Podcasts)", "Tumblr Video", 
    "Imgur Video", "Flickr Video", "Bilibili", "Douyin", "Kuaishou", "CapCut Templates", "Likee", "ShareChat", 
    "Moj Video", "Josh App", "Chingari", "Roposo", "Mitron", "MX TakaTak", "Voot", "Hotstar", "Zee5", 
    "SonyLIV", "JioCinema", "AltBalaji", "ErosNow", "Ullu", "Kumu", "Triller", "Dubsmash", "Byte", 
    "Firework", "Funimate", "Chico", "Zili", "Lasso", "BoloIndya", "Rizzle", "Glance", "Rumbler", 
    "BitChute", "Odysee", "Brighteon", "Utreon", "Gab TV", "NewTube", "Rumble", "Veoh", "Metacafe", 
    "Break", "FunnyOrDie", "LiveLeak", "WorldStarHipHop", "9GAG Video", "CollegeHumor", "Dailymotion", 
    "Crackle", "PopcornFlix", "Tubi TV", "Pluto TV", "IMDb Trailers", "TED Talks", "Khan Academy Videos", 
    "Coursera Videos", "Udemy Previews", "Twitch VODs", "Kick Clips", "Trovo Live", "Mildom", "OpenSea Media", 
    "Rarible Preview", "LooksRare Media", "Mintable Video", "SuperRare Animation", "Foundation Video", 
    "Audiomack", "Mixcloud", "Hearthis.at", "Freesound", "ReverbNation", "Spreaker", "Podbean", "Anchor.fm", 
    "Buzzsprout", "Blubrry", "Libsyn", "SoundClick", "DatPiff", "Livemixtapes", "MixTapeFactory", "MyMixtapez"
];

// 1. /support Endpoint
app.get('/support', (req, res) => {
    return res.status(200).json({
        status: "success",
        developer: "Ilyas Afridi",
        whatsapp_group: "https://ilyas-afridi-portfolio.vercel.app/",
        total_supported: SUPPORTED_PLATFORMS.length,
        supported_websites: SUPPORTED_PLATFORMS
    });
});

// 2. Probe: can this Vercel deployment reach convert1s? (diagnostic only)
// GET /probe-convert1s?url=<youtube-url>
// POSTs to hub.convert1s.com (same flow as the bot's convert1s tier),
// polls the statusUrl up to 2x (2s apart), returns the outcome.
// Kept under ~9s total so it fits the Vercel Hobby 10s function limit.
// If the conversion is still processing, the statusUrl is returned so
// the caller can finish polling it from anywhere.
app.get('/probe-convert1s', async (req, res) => {
    const videoUrl = req.query.url;
    if (!videoUrl) return res.status(400).json({ error: "Please provide a 'url' parameter." });
    const t0 = Date.now();
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    try {
        const postRes = await axios.post('https://hub.convert1s.com/api/download', {
            url: videoUrl, os: 'macos',
            output: { type: 'audio', format: 'mp3', quality: '' },
            audio: { bitrate: '128k' }
        }, {
            headers: {
                'Origin': 'https://media.ytmp3.gg',
                'Referer': 'https://media.ytmp3.gg/',
                'Content-Type': 'application/json',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            timeout: 8000
        });
        const statusUrl = postRes.data && postRes.data.statusUrl;
        if (!statusUrl) {
            return res.json({ reachable: false, stage: 'post', postStatus: postRes.status, ms: Date.now() - t0, body: String(postRes.data).slice(0, 200) });
        }
        let status = null, downloadUrl = null;
        for (let i = 0; i < 2; i++) {
            await sleep(2000);
            try {
                const st = await axios.get(statusUrl, { timeout: 4000 });
                status = st.data && st.data.status;
                if (status === 'completed' && st.data.downloadUrl) { downloadUrl = st.data.downloadUrl; break; }
                if (status === 'failed' || status === 'error') break;
            } catch (e) { /* keep polling */ }
        }
        return res.json({ reachable: true, stage: 'poll', title: postRes.data.title || null, duration: postRes.data.duration || null, status, downloadUrl, statusUrl, ms: Date.now() - t0 });
    } catch (e) {
        const code = e.response ? e.response.status : null;
        return res.json({ reachable: false, stage: 'post', postStatus: code, error: e.message, ms: Date.now() - t0 });
    }
});

// 3. Main Fetch & Mix Endpoint (mounted on both / and /api so the
// same deployment can also serve the downloader page at /)
app.get(['/', '/api'], async (req, res) => {
    const videoUrl = req.query.url;
    
    if (!videoUrl) {
        return res.status(400).json({ 
            error: "Please provide a 'url' parameter. Example: /?url=VIDEO_URL" 
        });
    }

    const fetchEndpoint = "https://savemedia.site/api/fetch.php";
    const headers = {
        'content-type': 'application/json',
        'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Mobile Safari/537.36'
    };

    try {
        const fetchRes = await axios.post(fetchEndpoint, { url: videoUrl }, { headers, timeout: 10000 });
        const metaData = fetchRes.data;

        const protocol = req.headers['x-forwarded-proto'] || 'http';
        const baseUrl = `${protocol}://${req.get('host')}`;

        let cleanFormats = [];
        if (metaData.formats && Array.isArray(metaData.formats)) {
            cleanFormats = metaData.formats.map(f => {
                const formatParam = f.format_id === 'best' ? 'best' : f.format_id;
                const extParam = f.ext || 'mp4';
                return {
                    quality: f.quality || "Standard",
                    type: f.type || "video",
                    extension: extParam,
                    download_url: `${baseUrl}/download-file?url=${encodeURIComponent(videoUrl)}&format=${formatParam}&ext=${extParam}`
                };
            });
        }

        const customResponse = {
            status: "success",
            developer: "Ilyas Afridi",
            join_group: "https://ilyas-afridi-portfolio.vercel.app/",
            video_info: {
                title: metaData.title || metaData.description || "Video File",
                thumbnail: metaData.thumbnail || metaData.cover || metaData.image || null,
                uploader: metaData.uploader || metaData.author_name || "Unknown Uploader",
                original_url: videoUrl,
                available_formats: cleanFormats
            }
        };

        return res.status(200).json(customResponse);

    } catch (error) {
        const protocol = req.headers['x-forwarded-proto'] || 'http';
        const baseUrl = `${protocol}://${req.get('host')}`;
        
        return res.status(200).json({
            status: "partial_success",
            developer: "Ilyas Afridi",
            join_group: "https://ilyas-afridi-portfolio.vercel.app/",
            video_info: {
                title: "Media File",
                original_url: videoUrl,
                available_formats: [
                    {
                        quality: "⭐ Best Quality (Auto)",
                        type: "video",
                        extension: "mp4",
                        download_url: `${baseUrl}/download-file?url=${encodeURIComponent(videoUrl)}&format=best&ext=mp4`
                    }
                ]
            }
        });
    }
});

// 3. Downloader Proxy Endpoint (Random Filename Generator)
app.get('/download-file', async (req, res) => {
    const targetUrl = req.query.url;
    const format = req.query.format || 'best';
    const ext = req.query.ext || 'mp4';

    if (!targetUrl) return res.status(400).send("Missing URL parameter");

    const downloadEndpoint = `https://savemedia.site/api/download.php?url=${encodeURIComponent(targetUrl)}&format=${format}&ext=${ext}`;

    try {
        const headers = {
            'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Mobile Safari/537.36'
        };

        const responseStream = await axios({
            method: 'get',
            url: downloadEndpoint,
            headers: headers,
            responseType: 'stream'
        });

        // 🎲 Yahan par 8 characters ka ek bilkul unique random alphanumeric code generate hoga (e.g., '6i3bjh7a')
        const randomString = crypto.randomBytes(4).toString('hex');
        
        const filename = `${randomString}.${ext}`;
        
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', responseStream.headers['content-type'] || (ext === 'mp3' ? 'audio/mpeg' : 'video/mp4'));
        
        responseStream.data.pipe(res);
    } catch (err) {
        res.status(500).send("Error streaming the file: " + err.message);
    }
});

module.exports = app;
