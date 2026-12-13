# Synthetic model evaluation

## Description classifier

The scikit-learn pipeline in `ai-ml-service/intelligence.py` uses unigram and bigram TF-IDF with Logistic Regression. It learns ten categories from 50 authored fictional phrases. Twenty independently worded synthetic phrases are held out and the vectorizer fits only the training set. The model records its classification report and confusion matrix in the generated evaluation artifact.

| Held-out metric | Result |
| --- | ---: |
| Accuracy | 1.00 |
| Macro precision | 1.00 |
| Macro recall | 1.00 |
| Macro F1 | 1.00 |

The holdout contains two examples per class and the confusion matrix has a count of two on each diagonal entry. The small authored vocabulary makes these results useful as a regression baseline only. The displayed probability is a model output. Unknown wording and low confidence can leave the category for manual review. Dispatch chooses the category, severity and resource quantities.

## Eligible-hospital ranking

The defaults are 40% capability, 30% resource headroom, 20% estimated travel time and 10% readiness. Each component is between 0 and 100. Eligibility first checks the hospital, emergency department, claimable inventory, requested capability, time estimate, capacity freshness and failed prior offers. Equal ETAs receive equal travel scores. Tie-breaking uses score, ETA and hospital ID.

FastAPI returns up to three eligible hospitals and the reasons other sites were excluded. Express checks that returned recommendations agree with its matching policy. It independently checks current inventory inside the reservation transaction. Forecasts and description classifier probabilities have no role in that transaction.

## Demand forecast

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
