import unittest
import sys
import json
from pathlib import Path
import pandas as pd
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from build_data import clean_sales, enrich, norm

class PipelineTests(unittest.TestCase):
    def test_exact_duplicate_and_conflicting_business_key_are_distinct(self):
        raw = pd.read_csv(ROOT / 'data/raw/vgsales.csv')
        clean, excluded, duplicates = clean_sales(raw)
        self.assertEqual(len(duplicates), 1)
        self.assertEqual(clean.conflict.sum(), 2)
        self.assertEqual(len(clean) + len(excluded) + len(duplicates), len(raw))

    def test_join_never_multiplies_or_overwrites_sales(self):
        raw = pd.read_csv(ROOT / 'data/raw/vgsales.csv')
        clean, _, _ = clean_sales(raw)
        joined = enrich(clean, pd.read_csv(ROOT / 'data/raw/ratings.csv'))
        self.assertEqual(len(clean), len(joined))
        for c in ['NA_Sales','EU_Sales','JP_Sales','Other_Sales','Global_Sales']:
            pd.testing.assert_series_equal(clean.set_index('source_row')[c].sort_index(), joined.set_index('source_row')[c].sort_index())
        self.assertTrue(joined.loc[joined['match']=='ambiguous','Critic_Score'].isna().all())

    def test_unknown_years_and_tbd_scores_are_not_fabricated(self):
        payload=json.loads((ROOT/'public/data/games.json').read_text(encoding='utf-8'))
        self.assertTrue(all(isinstance(r['year'],int) for r in payload['rows']))
        self.assertTrue(any(r['user'] is None for r in payload['rows']))
        self.assertTrue(all(r['user'] is None or 0 <= r['user'] <= 10 for r in payload['rows']))
        ratings = pd.read_csv(ROOT/'data/raw/ratings.csv')
        tbd_keys = {(norm(r.Name), norm(r.Platform), r.Year_of_Release) for r in ratings[ratings.User_Score.eq('tbd')].itertuples()}
        matched_tbd = [r for r in payload['rows'] if r['match']=='matched' and (norm(r['name']), norm(r['platform']), r['year']) in tbd_keys]
        self.assertGreater(len(matched_tbd), 0)
        self.assertTrue(all(r['user'] is None for r in matched_tbd))
        self.assertEqual(norm('  ＭＡＲＩＯ   Bros. '),'mario bros.')
        self.assertIsNone(norm(None))

if __name__=='__main__': unittest.main()
