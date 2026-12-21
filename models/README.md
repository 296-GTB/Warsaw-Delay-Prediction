# Models

Training code is kept in the project root: `train_xgboost.py`, `train_lightgbm.py`, `train_lstm.py` and `evaluate_models.py`.

Trained model files are excluded from GitHub because they are generated artifacts. `selected_model.json` records the model choice used by the application; check its contents and the API configuration when preparing local model files.

The current test comparison is in `results/test_metrics.csv`. XGBoost has the lowest listed test MAE, but its R² is modest and the evaluation uses a limited collection period. Treat this as a preliminary result, not a claim that the system is ready for operational use.

When sharing an updated model, record the training data period, feature set, configuration and evaluation results. Do not commit credentials or data files alongside it.
