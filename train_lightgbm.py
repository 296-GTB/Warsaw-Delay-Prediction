import numpy as np
import pandas as pd
import lightgbm as lgb
import joblib

from pathlib import Path
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

root = Path(__file__).resolve().parent

models = root / "models"
results = root / "results"

models.mkdir(exist_ok=True)
results.mkdir(exist_ok=True)

categorical = ["mode", "line", "stop_id", "direction_id"]

numerical = [
    "stop_sequence",
    "stop_lat",
    "stop_lon",
    "scheduled_hour",
    "minute_sin",
    "minute_cos",
    "day_of_week",
    "forecast_temperature_2m",
    "forecast_relative_humidity_2m",
    "forecast_precipitation",
    "forecast_rain",
    "forecast_snowfall",
    "forecast_wind_speed_10m"
]

features = categorical + numerical

df = pd.read_csv(
    root / "data/processed/dataset/model_dataset.csv",
    dtype={c: str for c in categorical}
)

for col in categorical:
    df[col] = df[col].fillna("unknown")

train = df[df["split"] == "train"].copy()
val = df[df["split"] == "validation"].copy()

y_train = train["delay_seconds"].to_numpy()
y_val = val["delay_seconds"].to_numpy()

scores = []

def evaluate(name, actual, predicted):
    result = {
        "model": name,
        "MAE_seconds": mean_absolute_error(actual, predicted),
        "RMSE_seconds": np.sqrt(mean_squared_error(actual, predicted)),
        "R2": r2_score(actual, predicted)
    }

    scores.append(result)

    print(
        f"{name}: MAE={result['MAE_seconds']:.2f}s | "
        f"RMSE={result['RMSE_seconds']:.2f}s | "
        f"R2={result['R2']:.4f}",
        flush=True
    )

print("\n=== BASELINE MODELS ===")

evaluate("Zero Delay", y_val, np.zeros(len(val)))

global_median = float(np.median(y_train))

evaluate(
    "Global Median",
    y_val,
    np.full(len(val), global_median)
)

route_cols = ["mode", "line"]
stop_cols = ["mode", "line", "stop_id", "direction_id"]

route_medians = train.groupby(route_cols)["delay_seconds"].median()
stop_medians = train.groupby(stop_cols)["delay_seconds"].median()

route_predictions = route_medians.reindex(
    pd.MultiIndex.from_frame(val[route_cols])
).to_numpy()

stop_predictions = stop_medians.reindex(
    pd.MultiIndex.from_frame(val[stop_cols])
).to_numpy()

baseline_predictions = np.where(
    np.isnan(stop_predictions),
    route_predictions,
    stop_predictions
)

baseline_predictions = np.where(
    np.isnan(baseline_predictions),
    global_median,
    baseline_predictions
)

evaluate("Historical Route-Stop Median", y_val, baseline_predictions)

print("\n=== TRAINING LIGHTGBM ===", flush=True)

category_map = {
    col: sorted(train[col].unique().tolist())
    for col in categorical
}

def prepare(frame):
    x = frame[features].copy()

    for col in categorical:
        x[col] = pd.Categorical(
            x[col], categories=category_map[col]
        )

    return x

X_train = prepare(train)
X_val = prepare(val)

model = lgb.LGBMRegressor(
    objective="regression_l1",
    n_estimators=600,
    learning_rate=0.05,
    num_leaves=31,
    random_state=42,
    n_jobs=6,
    verbosity=-1
)

model.fit(
    X_train,
    y_train,
    eval_set=[(X_val, y_val)],
    eval_metric="mae",
    categorical_feature=categorical,
    callbacks=[
        lgb.early_stopping(40),
        lgb.log_evaluation(50)
    ]
)

predictions = model.predict(X_val)
evaluate("LightGBM", y_val, predictions)

joblib.dump({
    "model": model,
    "features": features,
    "categorical": categorical,
    "category_map": category_map,
    "global_median": global_median,
    "route_medians": route_medians,
    "stop_medians": stop_medians
}, models / "lightgbm.joblib")

pd.DataFrame(scores).to_csv(
    results / "validation_metrics.csv",
    index=False
)

importance = pd.DataFrame({
    "feature": features,
    "importance": model.feature_importances_
}).sort_values("importance", ascending=False)

importance.to_csv(
    results / "lightgbm_feature_importance.csv",
    index=False
)

print("\n=== FEATURE IMPORTANCE ===")
print(importance.to_string(index=False))

print("\nSUCCESS: Baselines and LightGBM trained.")
