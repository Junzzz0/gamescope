"""Download and freeze a small, credited game-cover snapshot for offline display."""
from __future__ import annotations
import argparse
import hashlib
import io
import json
import urllib.parse
import urllib.request
import urllib.error
import time
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'media' / 'games'
MANIFEST = ROOT / 'public' / 'data' / 'game-media.json'
GAMES = [
    ('Wii Sports', 'Wii', 'Wii Sports', 'https://www.nintendo.com/de-de/Spiele/Wii/Wii-Sports-283971.html'),
    ('Super Mario Bros.', 'NES', 'Super Mario Bros.', None),
    ('Duck Hunt', 'NES', 'Duck Hunt', None),
    ('Tetris', 'GB', 'Tetris (Game Boy video game)', None),
    ('Mario Kart Wii', 'Wii', 'Mario Kart Wii', None),
    ('Wii Sports Resort', 'Wii', 'Wii Sports Resort', None),
    ('Nintendogs', 'DS', 'Nintendogs', None),
    ('Grand Theft Auto V', 'PS3', 'Grand Theft Auto V', 'https://www.rockstargames.com/gta-v'),
    ('Brain Age: Train Your Brain in Minutes a Day', 'DS', 'Brain Age: Train Your Brain in Minutes a Day!', None),
    ('Pokemon Red/Pokemon Blue', 'GB', 'Pokémon Red, Blue, and Yellow', None),
    ('Pokemon Gold/Pokemon Silver', 'GB', 'Pokémon Gold and Silver', None),
    ('New Super Mario Bros.', 'DS', 'New Super Mario Bros.', None),
    ('Pokemon Diamond/Pokemon Pearl', 'DS', 'Pokémon Diamond and Pearl', None),
    ('Pokemon Black/Pokemon White', 'DS', 'Pokémon Black and White', None),
    ('Grand Theft Auto: San Andreas', 'PS2', 'Grand Theft Auto: San Andreas', 'https://www.rockstargames.com/games/sanandreas'),
    ('Gran Turismo 4', 'PS2', 'Gran Turismo 4', 'https://www.gran-turismo.com/us/products/gt4/'),
]

def request_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={'User-Agent': 'GameScope-course-project/1.0'})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)

def request_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={
        'User-Agent': 'GameScope-course-project/1.0 (offline educational visualization)',
        'Referer': 'https://en.wikipedia.org/',
    })
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=45) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 3:
                raise
            time.sleep(4 * (attempt + 1))
    raise RuntimeError('Image request failed')

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true')
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    existing = {f"{r['name']}::{r['platform']}": r for r in json.loads(MANIFEST.read_text('utf-8'))} if MANIFEST.exists() else {}
    result = []
    for index, (name, platform, page, official) in enumerate(GAMES, 1):
        filename = f'{index:02d}-{platform.lower()}.webp'
        target = OUT / filename
        old = existing.get(f'{name}::{platform}')
        if args.refresh or not target.exists() or not old:
            time.sleep(1.5)
            endpoint = 'https://en.wikipedia.org/api/rest_v1/page/summary/' + urllib.parse.quote(page.replace(' ', '_'), safe='!()_')
            summary = request_json(endpoint)
            source = (summary.get('thumbnail') or summary.get('originalimage') or {}).get('source')
            if not source:
                raise RuntimeError(f'No lead image for {page}')
            raw = request_bytes(source)
            with Image.open(io.BytesIO(raw)) as image:
                image = image.convert('RGB')
                image.thumbnail((640, 800), Image.Resampling.LANCZOS)
                image.save(target, 'WEBP', quality=84, method=6)
            retrieved = datetime.now(timezone.utc).isoformat()
            detail = official or summary['content_urls']['desktop']['page']
            image_source = source
        else:
            retrieved = old['retrievedAt']
            detail = old['detailUrl']
            image_source = old['imageSourceUrl']
        result.append({
            'name': name, 'platform': platform, 'image': f'/media/games/{filename}',
            'alt': f'{name} 游戏封面', 'imageSourceUrl': image_source,
            'detailUrl': detail, 'sourceName': 'Wikipedia / Wikimedia（游戏资料优先链接官方页）',
            'retrievedAt': retrieved, 'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
        })
    MANIFEST.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', 'utf-8')
    print(f'Prepared {len(result)} local game images in {OUT}')

if __name__ == '__main__':
    main()
