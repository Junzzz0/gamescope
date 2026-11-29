"""Reproducible offline data build. Run: python scripts/build_data.py [--refresh]."""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import hashlib
import json
import math
import unicodedata
import urllib.request
import pandas as pd
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'
OUT = ROOT / 'public' / 'data'
SALES_URL = 'https://raw.githubusercontent.com/raghav-19/Video-Games-Sales-Data-Analysis/master/vgsales.csv'
RATING_URL = 'https://raw.githubusercontent.com/prasertcbs/basic-dataset/master/Video_Games_Sales_as_at_22_Dec_2016.csv'
MAP_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson'
SALES = ['NA_Sales', 'EU_Sales', 'JP_Sales', 'Other_Sales', 'Global_Sales']

def norm(v):
    return ' '.join(unicodedata.normalize('NFKC', str(v)).casefold().split()) if pd.notna(v) else None

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')), encoding='utf-8')

def acquire(name, url, refresh):
    p = RAW / name
    metadata = RAW / (name + '.source.json')
    provenance = json.loads(metadata.read_text(encoding='utf-8')) if metadata.exists() else None
    if refresh or not p.exists():
        with urllib.request.urlopen(url, timeout=60) as response:
            content = response.read()
        checksum = hashlib.sha256(content).hexdigest()
        if provenance and not refresh and checksum != provenance['sha256']:
            raise ValueError(f'Downloaded snapshot checksum mismatch: {p}. Use --refresh to accept the new snapshot.')
        if refresh or not provenance:
            provenance = {'url': url, 'downloaded_at': datetime.now(timezone.utc).isoformat(), 'sha256': checksum}
            write(metadata, provenance)
        p.write_bytes(content)
    if not provenance or hashlib.sha256(p.read_bytes()).hexdigest() != provenance['sha256']:
        raise ValueError(f'Snapshot checksum mismatch: {p}. Restore the saved source or use --refresh explicitly.')
    return p

def clean_sales(df):
    df = df.copy()
    df['source_row'] = np.arange(len(df)) + 2
    duplicate = df.drop(columns='source_row').duplicated()
    removed = df[duplicate].copy()
    df = df[~duplicate].copy()
    df['year'] = pd.to_numeric(df.Year, errors='coerce')
    df['_name'] = df.Name.map(norm)
    df['_platform'] = df.Platform.map(norm)
    keys = ['_name', '_platform', 'year']
    df['conflict'] = df.duplicated(keys, keep=False)
    df['suspect_year'] = (df.Platform == 'DS') & (df.year < 2004)
    valid = df.year.between(1980, 2016) & (df.year % 1 == 0)
    valid &= df.Name.notna() & df.Platform.notna()
    valid &= (df[SALES].notna() & (df[SALES] >= 0)).all(axis=1)
    excluded = df[~valid].copy()
    return df[valid].copy(), excluded, removed

def enrich(sales, ratings):
    ratings = ratings.copy()
    ratings['_name'] = ratings.Name.map(norm)
    ratings['_platform'] = ratings.Platform.map(norm)
    ratings['year'] = pd.to_numeric(ratings.Year_of_Release, errors='coerce')
    keys = ['_name', '_platform', 'year']
    ratings = ratings.dropna(subset=keys)
    ambiguous = ratings.duplicated(keys, keep=False)
    ambiguous_keys = set(map(tuple, ratings.loc[ambiguous, keys].values.tolist()))
    right = ratings[~ambiguous].copy()
    extra = ['Critic_Score', 'User_Score', 'Critic_Count', 'User_Count', 'Developer', 'Rating']
    merged = sales.merge(right[keys + extra], on=keys, how='left', validate='many_to_one', indicator=True)
    assert len(merged) == len(sales), 'Enrichment must never multiply sales rows'
    for c, maximum in [('Critic_Score', 100), ('User_Score', 10)]:
        merged[c] = pd.to_numeric(merged[c], errors='coerce')
        merged.loc[~merged[c].between(0, maximum), c] = np.nan
    for c in ['Critic_Count', 'User_Count']:
        merged[c] = pd.to_numeric(merged[c], errors='coerce')
        merged.loc[(merged[c] < 0) | (merged[c] % 1 != 0), c] = np.nan
    merged['match'] = ['ambiguous' if tuple(r[k] for k in keys) in ambiguous_keys or r['conflict'] else ('matched' if r['_merge'] == 'both' else 'unmatched') for _, r in merged.iterrows()]
    merged.loc[merged['match'] == 'ambiguous', extra] = np.nan
    return merged

def summary(rows, metric='global'):
    values = np.array([r[metric] for r in rows], dtype=float)
    total = float(values.sum())
    pub = {}
    for r in rows:
        pub[r['publisher']] = pub.get(r['publisher'], 0) + r[metric]
    ranked = sorted(pub.values(), reverse=True)
    return {'n': len(rows), 'total': total, 'mean': float(values.mean()) if len(values) else 0,
            'median': float(np.median(values)) if len(values) else 0,
            'cr5': sum(ranked[:5]) / total if total else None,
            'hhi': sum((v / total) ** 2 for v in ranked) if total else None}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true', help='Explicitly re-download external snapshots')
    args = parser.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    sales_path = acquire('vgsales.csv', SALES_URL, args.refresh)
    ratings_path = acquire('ratings.csv', RATING_URL, args.refresh)
    map_path = acquire('world.geojson', MAP_URL, args.refresh)
    original = pd.read_csv(sales_path)
    sales, excluded, duplicates = clean_sales(original)
    enriched = enrich(sales, pd.read_csv(ratings_path))
    def nullable(v):
        return None if pd.isna(v) else v
    rows = []
    for _, r in enriched.iterrows():
        flags = []
        if r.conflict: flags.append('同名同平台同年份存在冲突记录')
        if r.suspect_year: flags.append('疑似异常年份：DS 记录早于 2004，保留原值')
        row = {'id': 'vg-' + str(r.source_row), 'sourceRow': int(r.source_row), 'name': r.Name, 'platform': r.Platform,
               'year': int(r.year), 'genre': nullable(r.Genre) or 'Unknown', 'publisher': nullable(r.Publisher) or 'Unknown',
               'na': float(r.NA_Sales), 'eu': float(r.EU_Sales), 'jp': float(r.JP_Sales), 'other': float(r.Other_Sales), 'global': float(r.Global_Sales),
               'critic': nullable(r.Critic_Score), 'user': nullable(r.User_Score), 'criticCount': nullable(r.Critic_Count),
               'userCount': nullable(r.User_Count), 'developer': nullable(r.Developer), 'rating': nullable(r.Rating), 'match': r['match'], 'flags': flags}
        rows.append(row)
    generated = datetime.now(timezone.utc).isoformat()
    sources = []
    for name, path in [('原始销量', sales_path), ('评分扩展（2016-12-22 快照）', ratings_path), ('Natural Earth 世界底图', map_path)]:
        source = json.loads((RAW / (path.name + '.source.json')).read_text(encoding='utf-8'))
        sources.append({'name': name, 'file': 'data/raw/' + path.name, **source})
    audit = {'rawRows': len(original), 'exactDuplicates': len(duplicates), 'excludedRows': len(excluded), 'missingYears': int(original.Year.isna().sum()),
             'outOfRange': int((pd.to_numeric(original.Year, errors='coerce') > 2016).sum()), 'validRows': len(rows),
             'conflictRows': int(enriched.conflict.sum()), 'suspectYears': int(enriched.suspect_year.sum()),
             'matched': sum(r['match'] == 'matched' for r in rows), 'ambiguous': sum(r['match'] == 'ambiguous' for r in rows),
             'unmatched': sum(r['match'] == 'unmatched' for r in rows), 'criticAvailable': sum(r['critic'] is not None for r in rows),
             'userAvailable': sum(r['user'] is not None for r in rows), 'bothAvailable': sum(r['critic'] is not None and r['user'] is not None for r in rows),
             'globalTotal': sum(r['global'] for r in rows), 'regionalTotal': sum(r[k] for r in rows for k in ['na', 'eu', 'jp', 'other']),
             'flags': [r for r in rows if r['flags']]}
    write(OUT / 'games.json', {'version': 1, 'rows': rows})
    write(OUT / 'manifest.json', {'version': 1, 'generated': generated, 'sources': sources, 'audit': audit, 'summary': summary(rows)})
    world = json.loads(map_path.read_text(encoding='utf-8'))
    for feature in world['features']:
        feature['properties'] = {'name': feature['properties'].get('NAME', feature['properties'].get('ADMIN', 'Unknown'))}
    world['features'] = [f for f in world['features'] if f['properties']['name'] != 'Antarctica']
    write(OUT / 'world.json', world)
    excluded.to_csv(ROOT / 'data' / 'excluded_records.csv', index=False, encoding='utf-8-sig')
    duplicates.to_csv(ROOT / 'data' / 'exact_duplicates.csv', index=False, encoding='utf-8-sig')
    enriched[['source_row', 'Name', 'Platform', 'year', 'match', 'conflict', 'suspect_year']].to_csv(ROOT / 'data' / 'matching_audit.csv', index=False, encoding='utf-8-sig')
    fixtures = []
    for name, subset in [('all', rows), ('jp-2000-2010', [r for r in rows if 2000 <= r['year'] <= 2010]), ('PS3', [r for r in rows if r['platform'] == 'PS3']), ('empty', [])]:
        metric = 'jp' if name.startswith('jp') else 'global'
        fixtures.append({'name': name, 'metric': metric, 'expected': summary(subset, metric)})
    write(ROOT / 'tests' / 'golden.json', fixtures)
    print(json.dumps(audit, ensure_ascii=True, indent=2))

if __name__ == '__main__':
    main()
