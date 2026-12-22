/**
 * Resize Board Game Images on Bunny Storage
 *
 * Downloads all board game images from Bunny CDN, resizes them to max 300x300
 * using sharp, and re-uploads to Bunny Storage (overwriting originals).
 *
 * Usage:
 *   node scripts/resize-board-game-images.js
 *
 * Required environment variables:
 *   BUNNY_STORAGE_API_KEY - Your Bunny Storage zone password/API key
 *   BUNNY_STORAGE_ZONE    - Storage zone name (default: dicebastion)
 *   BUNNY_PULL_ZONE_ID    - Pull zone ID for cache purging (optional)
 *   BUNNY_API_KEY         - Bunny account API key for cache purging (optional)
 */

require('dotenv').config();

const https = require('https');
const sharp = require('sharp');

// Configuration
const BUNNY_STORAGE_API_KEY = process.env.BUNNY_STORAGE_API_KEY;
const BUNNY_STORAGE_ZONE = process.env.BUNNY_STORAGE_ZONE || 'dicebastion';
const BUNNY_CDN_URL = process.env.BUNNY_CDN_URL || 'https://dicebastion.b-cdn.net';
const BUNNY_PULL_ZONE_ID = process.env.BUNNY_PULL_ZONE_ID;
const BUNNY_API_KEY = process.env.BUNNY_API_KEY;

const STORAGE_API_BASE = `https://storage.bunnycdn.com/${BUNNY_STORAGE_ZONE}`;
const MAX_SIZE = 300; // Max width/height in pixels (2x retina for 150px display)
const JPEG_QUALITY = 82;

// Fetch JSON from URL
function fetchJSON(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: { 'User-Agent': 'DiceBastion/1.0 (+https://dicebastion.com)' }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`Invalid JSON: ${e.message}`));
          }
        } else {
          reject(new Error(`HTTP ${res.statusCode}`));
        }
      });
    }).on('error', reject);
  });
}

// Download binary data
function fetchBinary(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: { 'User-Agent': 'DiceBastion/1.0 (+https://dicebastion.com)' }
    }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    }).on('error', reject);
  });
}

// Upload to Bunny Storage
async function uploadToBunny(path, data, contentType = 'image/jpeg') {
  return new Promise((resolve, reject) => {
    const url = new URL(`${STORAGE_API_BASE}/${path}`);
    const req = https.request({
      hostname: url.hostname,
      path: url.pathname,
      method: 'PUT',
      headers: {
        'AccessKey': BUNNY_STORAGE_API_KEY,
        'Content-Type': contentType,
        'Content-Length': data.length
      }
    }, (res) => {
      let responseData = '';
      res.on('data', chunk => responseData += chunk);
      res.on('end', () => {
        if (res.statusCode === 201 || res.statusCode === 200) {
          resolve();
        } else {
          reject(new Error(`Upload failed (${res.statusCode}): ${responseData}`));
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

// Purge CDN cache for a specific URL
async function purgeCache(url) {
  if (!BUNNY_PULL_ZONE_ID || !BUNNY_API_KEY) {
    console.log('   (skipping cache purge - BUNNY_PULL_ZONE_ID or BUNNY_API_KEY not set)');
    return;
  }

  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({ url });
    const req = https.request({
      hostname: 'api.bunny.net',
      path: `/pullzone/${BUNNY_PULL_ZONE_ID}/purgeCache`,
      method: 'POST',
      headers: {
        'AccessKey': BUNNY_API_KEY,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200 || res.statusCode === 204) {
          resolve();
        } else {
          console.warn(`   Cache purge returned ${res.statusCode}: ${data}`);
          resolve(); // Don't fail the whole script for cache purge issues
        }
      });
    });
    req.on('error', (e) => {
      console.warn(`   Cache purge failed: ${e.message}`);
      resolve(); // Don't fail the whole script
    });
    req.write(postData);
    req.end();
  });
}

// Extract the storage path from a Bunny CDN URL
// e.g. "https://dicebastion.b-cdn.net/boardgames/images/123.jpg" -> "boardgames/images/123.jpg"
function cdnUrlToStoragePath(cdnUrl) {
  const cdnBase = BUNNY_CDN_URL.replace(/\/+$/, '');
  if (!cdnUrl.startsWith(cdnBase)) return null;
  return cdnUrl.slice(cdnBase.length + 1);
}

// Resize a single image
async function resizeImage(game) {
  const imageUrl = game.image_url || game.imageUrl;
  if (!imageUrl || !imageUrl.includes('b-cdn.net')) {
    return { skipped: true, reason: 'not a Bunny CDN URL' };
  }

  const storagePath = cdnUrlToStoragePath(imageUrl);
  if (!storagePath) {
    return { skipped: true, reason: 'could not parse storage path' };
  }

  try {
    // Download original
    const originalBuffer = await fetchBinary(imageUrl);
    const originalSize = originalBuffer.length;

    // Get image metadata
    const metadata = await sharp(originalBuffer).metadata();
    const { width, height } = metadata;

    // Skip if already small enough
    if (width <= MAX_SIZE && height <= MAX_SIZE) {
      return { skipped: true, reason: `already ${width}x${height}` };
    }

    // Resize: scale to fit within MAX_SIZE x MAX_SIZE, maintain aspect ratio
    const resizedBuffer = await sharp(originalBuffer)
      .resize(MAX_SIZE, MAX_SIZE, {
        fit: 'inside',
        withoutEnlargement: true
      })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer();

    const newSize = resizedBuffer.length;
    const savings = Math.round((1 - newSize / originalSize) * 100);

    // Determine the storage path - always save as .jpg since we're converting
    const pathWithoutExt = storagePath.replace(/\.[^.]+$/, '');
    const newStoragePath = `${pathWithoutExt}.jpg`;

    // Upload resized image
    await uploadToBunny(newStoragePath, resizedBuffer, 'image/jpeg');

    // Purge CDN cache for both old and new URLs
    const newCdnUrl = `${BUNNY_CDN_URL}/${newStoragePath}`;
    await purgeCache(imageUrl);
    if (newCdnUrl !== imageUrl) {
      await purgeCache(newCdnUrl);
    }

    return {
      success: true,
      game: game.name,
      originalSize,
      newSize,
      savings,
      oldUrl: imageUrl,
      newUrl: newCdnUrl,
      dimensions: `${width}x${height} -> ${Math.min(width, MAX_SIZE)}x${Math.min(height, MAX_SIZE)}`
    };
  } catch (error) {
    return { success: false, game: game.name, error: error.message };
  }
}

// Main function
async function main() {
  console.log('🖼️  Board Game Image Resize Script');
  console.log('=====================================\n');

  if (!BUNNY_STORAGE_API_KEY) {
    console.error('❌ BUNNY_STORAGE_API_KEY environment variable is required');
    console.error('   Set it in your .env file or export it before running');
    process.exit(1);
  }

  // Fetch the list of games from data.json
  console.log('📥 Fetching game list from Bunny CDN...');
  let data;
  try {
    data = await fetchJSON(`${BUNNY_CDN_URL}/boardgames/data.json`);
  } catch (error) {
    console.error(`❌ Failed to fetch data.json: ${error.message}`);
    process.exit(1);
  }

  const games = data.games || data;
  if (!Array.isArray(games)) {
    console.error('❌ Unexpected data format in data.json');
    process.exit(1);
  }

  console.log(`✅ Found ${games.length} games\n`);

  // Process each game
  let resized = 0;
  let skipped = 0;
  let failed = 0;
  let totalSavings = 0;

  for (let i = 0; i < games.length; i++) {
    const game = games[i];
    const progress = `[${i + 1}/${games.length}]`;

    process.stdout.write(`${progress} ${game.name}... `);

    const result = await resizeImage(game);

    if (result.skipped) {
      console.log(`⏭️  ${result.reason}`);
      skipped++;
    } else if (result.success) {
      console.log(`✅ ${result.dimensions}, ${Math.round(result.originalSize / 1024)}KB -> ${Math.round(result.newSize / 1024)}KB (-${result.savings}%)`);
      resized++;
      totalSavings += (result.originalSize - result.newSize);

      // If the URL changed (extension changed to .jpg), we need to update the database
      if (result.oldUrl !== result.newUrl) {
        console.log(`   ⚠️  URL changed: ${result.oldUrl} -> ${result.newUrl}`);
        console.log(`   ℹ️  You may need to update the database image_url for this game`);
      }
    } else {
      console.log(`❌ ${result.error}`);
      failed++;
    }

    // Small delay to avoid rate limiting
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  // Summary
  console.log('\n=====================================');
  console.log('📊 Summary:');
  console.log(`   Resized:  ${resized}`);
  console.log(`   Skipped:  ${skipped}`);
  console.log(`   Failed:   ${failed}`);
  console.log(`   Saved:    ${Math.round(totalSavings / 1024 / 1024 * 100) / 100} MB total`);
  console.log('=====================================');

  if (resized > 0) {
    console.log('\n⚠️  Important: Some image URLs may have changed (e.g., .png -> .jpg).');
    console.log('   Run the BGG sync from the admin panel to update the database with new URLs.');
  }
}

main().catch(error => {
  console.error('❌ Fatal error:', error.message);
  process.exit(1);
});
