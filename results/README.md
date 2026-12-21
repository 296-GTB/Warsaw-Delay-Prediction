# Results

This folder contains small evaluation outputs that can be reviewed and versioned with the source code. Large prediction-level outputs are excluded.

- `validation_metrics.csv` contains validation comparisons used during model development.
- `test_metrics.csv` contains the comparison on the current held-out test split.
- `test_metrics_by_mode.csv` breaks down test results by transport mode.
- `lightgbm_feature_importance.csv` contains LightGBM feature-importance values.

For regression, MAE is the average absolute prediction error in seconds; lower is better. RMSE gives larger errors more weight. R² describes how much variation the model explains relative to a mean-based reference; it can be negative and is not an accuracy percentage.

Current test results from `test_metrics.csv`:

| Model | MAE (s) | RMSE (s) | R² |
|---|---:|---:|---:|
| XGBoost | 95.75 | 155.27 | 0.097 |
| LightGBM | 96.56 | 155.42 | 0.096 |
| LSTM | 100.72 | 164.95 | -0.019 |
| Zero Delay | 112.85 | 184.26 | -0.271 |
| Global Median | 132.88 | 176.61 | -0.168 |
| Historical Route-Stop Median | 224.64 | 348.69 | -3.552 |

These results are preliminary: the labelled data covers a limited period, and the target comes from GPS-to-schedule matching. They do not establish performance across seasons, routes or future service dates.
