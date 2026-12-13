# Synthetic model evaluation

`ai-ml-service/training.py` generates a deterministic fictional dataset and saves a versioned Joblib artifact at build time. No real records are used. The training set uses days 7–76, the calibration interval uses days 77–90, and the held-out evaluation uses days 91–104. Features contain only data available before the predicted day.

| Feature | Meaning |
| --- | --- |
| hospital, resource | Fictional site and demand series |
| day, weekday | Synthetic timeline and day-of-week |
| prior_day, prior_week | Requests observed on the preceding day or the same day in the previous week |
| rolling_week | Average observed requests in the preceding seven days |
| requests | Next-day target count |

The regularized-depth Random Forest is compared with a seasonal prior-week baseline. The interval uses a 90th-percentile absolute calibration error per resource. Reported coverage is measured on unseen synthetic days. It is empirical error coverage, not a clinical confidence claim.

| Resource | Holdout MAE | Prior-week MAE | Interval coverage |
| --- | ---: | ---: | ---: |
| ICU | 1.228 | 1.579 | 84.3% |
| Emergency beds | 1.255 | 1.743 | 92.9% |
| Oxygen | 1.144 | 1.586 | 89.3% |
| Ventilators | 1.154 | 1.493 | 90.7% |
| Emergency department visits | 1.227 | 1.586 | 83.6% |
| Blood units | 1.173 | 1.493 | 91.4% |

Each row uses 140 holdout observations. The evaluation endpoint also returns global feature importance. DBSCAN clusters fixed fictional incident coordinates. Hospital routing and ambulance allocation are separate deterministic systems and do not consume these estimates. The local fallback is labelled with its own version and methodology.
