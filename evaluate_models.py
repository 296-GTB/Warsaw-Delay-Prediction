import json
import numpy as np
import pandas as pd
import joblib
import torch

from pathlib import Path
from torch.utils.data import DataLoader
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from train_lstm import DelayLSTM, prepare

root = Path(__file__).resolve().parent

results = root / "results"
models = root / "models"

lgb = joblib.load(models / "lightgbm.joblib")
xgb = joblib.load(models / "xgboost.joblib")
config = joblib.load(models / "lstm_config.joblib")

categorical = lgb["categorical"]

df = pd.read_csv(
    root / "data/processed/dataset/model_dataset.csv",
    dtype={c: str for c in categorical}
)

test = df[df["split"] == "test"].copy().reset_index(drop=True)

for col in categorical:
    test[col] = test[col].fillna("unknown")

actual = test["delay_seconds"].to_numpy()

validation = pd.read_csv(results / "validation_metrics.csv")

ml_models = ["LightGBM", "XGBoost", "LSTM"]

selected = validation[
    validation["model"].isin(ml_models)
].sort_values("MAE_seconds").iloc[0]["model"]

print("Selected from validation:", selected)
print("Test records:", len(test))

predictions = {}

predictions["Zero Delay"] = np.zeros(len(test))
predictions["Global Median"] = np.full(
    len(test), lgb["global_median"]
)

route = lgb["route_medians"].reindex(
    pd.MultiIndex.from_frame(test[["mode", "line"]])
).to_numpy()

stop = lgb["stop_medians"].reindex(
    pd.MultiIndex.from_frame(
        test[["mode", "line", "stop_id", "direction_id"]]
    )
).to_numpy()

historical = np.where(np.isnan(stop), route, stop)

predictions["Historical Route-Stop Median"] = np.where(
    np.isnan(historical),
    lgb["global_median"],
    historical
)

def prepare_tree(bundle):
    x = test[bundle["features"]].copy()

    for col in bundle["categorical"]:
        x[col] = pd.Categorical(
            x[col],
            categories=bundle["category_map"][col]
        )

    return x

print("\nEvaluating LightGBM...")

predictions["LightGBM"] = lgb["model"].predict(
    prepare_tree(lgb)
)

print("Evaluating XGBoost...")

predictions["XGBoost"] = xgb["model"].predict(
    prepare_tree(xgb)
)

print("Evaluating LSTM...")

model = DelayLSTM(
    config["sizes"],
    len(config["numeric"])
)

model.load_state_dict(
    torch.load(
        models / "lstm.pt",
        map_location="cpu",
        weights_only=True
    )
)

model.eval()

dataset = prepare(
    test,
    config["categorical"],
    config["numeric"],
    config["category_map"],
    config["scaler"]
)

loader = DataLoader(
    dataset, batch_size=1024, shuffle=False
)

lstm_predictions = []

with torch.no_grad():
    for seq, cat, num, target in loader:
        lstm_predictions.extend(
            model(seq, cat, num).numpy()
            * config["target_scale"]
        )

predictions["LSTM"] = np.array(lstm_predictions)

def metrics(name, y, predicted):
    return {
        "model": name,
        "MAE_seconds": mean_absolute_error(y, predicted),
        "RMSE_seconds": np.sqrt(mean_squared_error(y, predicted)),
        "R2": r2_score(y, predicted)
    }

scores = []
mode_scores = []

for name, predicted in predictions.items():
    scores.append(metrics(name, actual, predicted))

    for mode in ("bus", "tram"):
        mask = test["mode"].to_numpy() == mode

        if mask.any():
            row = metrics(name, actual[mask], predicted[mask])
            row["mode"] = mode
            row["records"] = int(mask.sum())
            mode_scores.append(row)

scores = pd.DataFrame(scores).sort_values("MAE_seconds")

scores.to_csv(results / "test_metrics.csv", index=False)

pd.DataFrame(mode_scores).to_csv(
    results / "test_metrics_by_mode.csv", index=False
)

output = test[[
    "service_date",
    "scheduled_datetime",
    "trip_id",
    "mode",
    "line",
    "stop_id",
    "delay_seconds"
]].copy()

for name, predicted in predictions.items():
    output[name] = predicted

output.to_csv(results / "test_predictions.csv", index=False)

with (models / "selected_model.json").open("w") as file:
    json.dump({
        "selected_ml_model": selected,
        "selection_metric": "validation_MAE_seconds"
    }, file, indent=2)

print("\n=== VALIDATION METRICS ===")
print(validation.round(4).to_string(index=False))

print("\n=== FINAL TEST METRICS ===")
print(scores.round(4).to_string(index=False))

print("\nSelected ML model:", selected)
print("SUCCESS: Final model evaluation completed.")
