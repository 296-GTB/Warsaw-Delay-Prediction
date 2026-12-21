import os
import psycopg
import pandas as pd

from psycopg.rows import dict_row

def connect():
    return psycopg.connect(
        host="127.0.0.1",
        port=5432,
        dbname="warsaw_transit",
        user="warsaw_app",
        password=os.environ["WARSAW_DB_PASSWORD"],
        connect_timeout=10
    )

def fetch_records(query, params=()):
    with connect() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(query, params)
            return cur.fetchall()

def fetch_frame(query, params=()):
    return pd.DataFrame(fetch_records(query, params))
