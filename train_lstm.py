import csv
import copy
import numpy as np
import pandas as pd
import joblib
import torch

from pathlib import Path
from collections import defaultdict
from torch import nn
from torch.utils.data import DataLoader, TensorDataset
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

ROOT = Path(__file__).resolve().parent
WINDOW = 5
TARGET_SCALE = 300.0

torch.manual_seed(42)
torch.set_num_threads(4)

def seconds(value):
    h, m, s = map(int, value.split(":"))
    return h * 3600 + m * 60 + s

def build_context(frame):
    wanted = set(zip(
        frame["service_date"],
        frame["mode"],
        frame["trip_id"]
    ))

    schedules = defaultdict(list)

    for day in sorted(frame["service_date"].unique()):
        path = ROOT / f"data/processed/schedules/schedule_{day}.csv"

        print("Loading route sequences:", day, flush=True)

        with path.open(encoding="utf-8-sig") as file:
            for row in csv.DictReader(file):
                key = (day, row["mode"], row["trip_id"])

                if key in wanted:
                    schedules[key].append((
                        int(row["stop_sequence"]),
                        float(row["stop_lat"]),
                        float(row["stop_lon"]),
                        seconds(row["arrival_time"])
                    ))

    positions = {}

    for key, stops in schedules.items():
        stops.sort()
        positions[key] = {
            stop[0]: i for i, stop in enumerate(stops)
        }

    output = np.zeros((len(frame), WINDOW, 5), dtype=np.float32)

    for i, row in enumerate(frame.itertuples(index=False)):
        key = (row.service_date, row.mode, row.trip_id)
        stops = schedules[key]
        pos = positions[key][int(row.stop_sequence)]
        current = stops[pos][3]

        recent = stops[max(0, pos-WINDOW+1):pos+1]

        for j, stop in enumerate(recent, start=WINDOW-len(recent)):
            seq, lat, lon, timestamp = stop

            output[i, j] = [
                (lat - 52.23) / 0.2,
                (lon - 21.01) / 0.2,
                seq / 100,
                (timestamp - current) / 3600,
                1.0
            ]

    return output

class DelayLSTM(nn.Module):
    def __init__(self, sizes, numeric_count):
        super().__init__()

        dims = [4, 8, 16, 4]

        self.embeddings = nn.ModuleList([
            nn.Embedding(size, dim)
            for size, dim in zip(sizes, dims)
        ])

        self.lstm = nn.LSTM(
            input_size=5,
            hidden_size=32,
            batch_first=True
        )

        self.head = nn.Sequential(
            nn.Linear(32 + sum(dims) + numeric_count, 64),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(64, 32),
            nn.ReLU(),
            nn.Linear(32, 1)
        )

    def forward(self, sequence, categories, numeric):
        _, (hidden, _) = self.lstm(sequence)

        embedded = [
            layer(categories[:, i])
            for i, layer in enumerate(self.embeddings)
        ]

        combined = torch.cat(
            [hidden[-1], numeric] + embedded,
            dim=1
        )

        return self.head(combined).squeeze(1)

def prepare(frame, categorical, numeric, category_map, scaler):
    context = build_context(frame)

    cats = np.column_stack([
        pd.Categorical(
            frame[c].fillna("unknown"),
            categories=category_map[c]
        ).codes.astype(np.int64) + 1
        for c in categorical
    ])

    nums = scaler.transform(
        frame[numeric]
    ).astype(np.float32)

    targets = (
        frame["delay_seconds"].to_numpy(dtype=np.float32)
        / TARGET_SCALE
    )

    return TensorDataset(
        torch.from_numpy(context),
        torch.from_numpy(cats),
        torch.from_numpy(nums),
        torch.from_numpy(targets)
    )

def main():
    bundle = joblib.load(ROOT / "models/lightgbm.joblib")

    categorical = bundle["categorical"]
    category_map = bundle["category_map"]

    numeric = [
        c for c in bundle["features"]
        if c not in categorical
    ]

    df = pd.read_csv(
        ROOT / "data/processed/dataset/model_dataset.csv",
        dtype={c: str for c in categorical}
    )

    train = df[df["split"] == "train"].copy()
    val = df[df["split"] == "validation"].copy()

    scaler = StandardScaler()
    scaler.fit(train[numeric])

    print("Preparing training sequences...", flush=True)

    train_data = prepare(
        train, categorical, numeric, category_map, scaler
    )

    print("Preparing validation sequences...", flush=True)

    val_data = prepare(
        val, categorical, numeric, category_map, scaler
    )

    train_loader = DataLoader(
        train_data, batch_size=1024, shuffle=True
    )

    val_loader = DataLoader(
        val_data, batch_size=1024, shuffle=False
    )

    sizes = [
        len(category_map[c]) + 1
        for c in categorical
    ]

    model = DelayLSTM(sizes, len(numeric))

    optimizer = torch.optim.AdamW(
        model.parameters(), lr=0.001
    )

    loss_fn = nn.L1Loss()
    best_mae = float("inf")
    best_state = None
    patience = 0

    print("\n=== TRAINING LSTM ===", flush=True)

    for epoch in range(1, 21):
        model.train()
        train_loss = 0

        for seq, cat, num, target in train_loader:
            optimizer.zero_grad()

            output = model(seq, cat, num)
            loss = loss_fn(output, target)

            loss.backward()
            optimizer.step()

            train_loss += loss.item() * len(target)

        model.eval()
        predictions = []

        with torch.no_grad():
            for seq, cat, num, target in val_loader:
                predictions.extend(
                    model(seq, cat, num).numpy() * TARGET_SCALE
                )

        mae = mean_absolute_error(val["delay_seconds"], predictions)

        print(
            f"Epoch {epoch:02d}/20 | "
            f"Train MAE: {train_loss/len(train_data)*TARGET_SCALE:.2f}s | "
            f"Validation MAE: {mae:.2f}s",
            flush=True
        )

        if mae < best_mae:
            best_mae = mae
            best_state = copy.deepcopy(model.state_dict())
            best_epoch = epoch
            patience = 0
        else:
            patience += 1

        if patience >= 4:
            print("Early stopping activated.")
            break

    model.load_state_dict(best_state)
    model.eval()

    predictions = []

    with torch.no_grad():
        for seq, cat, num, target in val_loader:
            predictions.extend(
                model(seq, cat, num).numpy() * TARGET_SCALE
            )

    actual = val["delay_seconds"]

    result = {
        "model": "LSTM",
        "MAE_seconds": mean_absolute_error(actual, predictions),
        "RMSE_seconds": np.sqrt(mean_squared_error(actual, predictions)),
        "R2": r2_score(actual, predictions)
    }

    torch.save(
        model.state_dict(),
        ROOT / "models/lstm.pt"
    )

    joblib.dump({
        "scaler": scaler,
        "category_map": category_map,
        "categorical": categorical,
        "numeric": numeric,
        "sizes": sizes,
        "best_epoch": best_epoch,
        "window": WINDOW,
        "target_scale": TARGET_SCALE
    }, ROOT / "models/lstm_config.joblib")

    path = ROOT / "results/validation_metrics.csv"

    scores = pd.read_csv(path)
    scores = scores[scores["model"] != "LSTM"]

    scores = pd.concat(
        [scores, pd.DataFrame([result])],
        ignore_index=True
    )

    scores.to_csv(path, index=False)

    print("\n=== MODEL COMPARISON ===")
    print(scores.round(4).to_string(index=False))

    print("\nBest LSTM epoch:", best_epoch)
    print("SUCCESS: LSTM trained.")

if __name__ == "__main__":
    main()
