"""Offline regression checks for ZTM calendar and GPS matching without a database."""

import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]


class OfficialSourceTests(unittest.TestCase):
    def test_calendar_exceptions_without_frequency_or_brigade(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            shutil.copyfile(ROOT / "prepare_gtfs.py", path / "prepare_gtfs.py")
            feed = path / "data/raw/gtfs/ztm_2026-12-23"
            feed.mkdir(parents=True)
            data = {
                "calendar": "service_id,start_date,end_date,wednesday\nA,20261222,20261231,1\nB,20261222,20261231,0\nC,20261222,20261231,1\n",
                "calendar_dates": "service_id,date,exception_type\nA,20261223,2\nB,20261223,1\n",
                "routes": "route_id,route_type,route_short_name\nR,0,9\n",
                "stops": "stop_id,stop_name,stop_lat,stop_lon\n1,Centrum,52.2,21.0\n",
                "trips": "service_id,trip_id,route_id,direction_id\nA,removed,R,0\nB,added,R,0\nC,regular,R,0\n",
                "stop_times": "trip_id,stop_id,stop_sequence,arrival_time,departure_time\n"
                + "".join(
                    f"{n},1,1,24:01:00,24:01:00\n"
                    for n in ("removed", "added", "regular")
                ),
            }
            for name, text in data.items():
                (feed / (name + ".txt")).write_text(text)
            subprocess.run(
                [sys.executable, "prepare_gtfs.py", "--date", "2026-12-23"],
                cwd=temp,
                check=True,
                capture_output=True,
            )
            output = (
                path / "data/processed/schedules/schedule_2026-12-23.csv"
            ).read_text()
            self.assertIn("tram,9,,added", output)
            self.assertIn("tram,9,,regular", output)
            self.assertNotIn("removed", output)

    def test_matching(self):
        db = Mock()
        with patch.dict(sys.modules, {"database": db}):
            scope = runpy.run_path(str(ROOT / "live_matching.py"))
        now = datetime(2026, 12, 23, 13, 0, tzinfo=scope["WARSAW"])
        stops = [
            dict(
                trip_id="T",
                stop_sequence=i,
                stop_name="S",
                arrival_time=t,
                stop_lat=52 + i * 0.001,
                stop_lon=21,
                brigade=None,
            )
            for i, t in [(1, "12:59:30"), (2, "13:00:00")]
        ]
        gps = [
            dict(
                vehicle=7,
                brigade="001",
                latitude=52 + i * 0.001,
                longitude=21,
                observed_at=now - timedelta(seconds=(2 - i) * 30),
            )
            for i in range(3)
        ]
        clock = Mock(wraps=datetime)
        clock.now.return_value = now
        match = scope["match_route"]
        with patch.dict(match.__globals__, datetime=clock):
            for schedule, expected in [
                (stops, 1),
                (stops + [dict(stops[1], trip_id="X")], 0),
                ([dict(s, brigade="1") for s in stops], 1),
                ([dict(s, arrival_time="12:50:00") for s in stops], 0),
            ]:
                db.fetch_records.side_effect = [schedule, gps]
                self.assertEqual(len(match("2026-12-23", "bus", "1")), expected)


if __name__ == "__main__":
    unittest.main()
