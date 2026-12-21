import numpy as np
import pandas as pd
import joblib

from pathlib import Path
from xgboost import XGBRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

root = Path(__file__).resolve().parent

bundle = joblib.load(root / "models/lightgbm.joblib")

features = bundle["features"]
categorical = bundle["categorical"]
category_map = bundle["category_map"]

df = pd.read_csv(
    root / "data/processed/dataset/model_dataset.csv",
    dtype={c: str for c in categorical}
)

train = df[df["split"] == "train"].copy()
val = df[df["split"] == "validation"].copy()

def prepare(frame):
    x = frame[features].copy()

    for col in categorical:
        x[col] = pd.Categorical(
            x[col].fillna("unknown"),
            categories=category_map[col]
        )

    return x

X_train = prepare(train)
X_val = prepare(val)

y_train = train["delay_seconds"].to_numpy()
y_val = val["delay_seconds"].to_numpy()

print("\n=== TRAINING XGBOOST ===", flush=True)

model = XGBRegressor(
    objective="reg:absoluteerror",
    n_estimators=600,
    learning_rate=0.05,
    max_depth=6,
    tree_method="hist",
    enable_categorical=True,
    eval_metric="mae",
    early_stopping_rounds=40,
    random_state=42,
    n_jobs=6
)

model.fit(
    X_train,
    y_train,
    eval_set=[(X_val, y_val)],
    verbose=50
)

predictions = model.predict(X_val)

result = {
    "model": "XGBoost",
    "MAE_seconds": mean_absolute_error(y_val, predictions),
    "RMSE_seconds": np.sqrt(mean_squared_error(y_val, predictions)),
    "R2": r2_score(y_val, predictions)
}

joblib.dump({
    "model": model,
    "features": features,
    "categorical": categorical,
    "category_map": category_map
}, root / "models/xgboost.joblib")

model.save_model(root / "models/xgboost.json")

path = root / "results/validation_metrics.csv"

scores = pd.read_csv(path)
scores = scores[scores["model"] != "XGBoost"]
scores = pd.concat(
    [scores, pd.DataFrame([result])],
    ignore_index=True
)

scores.to_csv(path, index=False)

print("\n=== MODEL COMPARISON ===")
print(scores.round(4).to_string(index=False))

print("\nBest iteration:", model.best_iteration)
print("SUCCESS: XGBoost trained.")
