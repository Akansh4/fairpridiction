# SmartRide – Cab, Bike & Auto Fare Prediction

A complete, responsive Flask web application powered by trained **scikit-learn** machine learning models and the official **Delhi 2023 Rate Card** for predicting cab, bike, and auto-rickshaw fares in Indian Rupees (₹).

---

## Features

- **ML Fare Estimator (`POST /predict`)**: Predicts fares using trained `HistGradientBoosting` models on 376,725 clean passenger rides across 5 Indian ride datasets (`bengaluru_ola`, `bookings`, `indore_ola`, `ncr_events`, `rides_data`).
  - Point fare prediction in **₹ (INR)**
  - **80% prediction interval** (P10 – P90 quantile models)
  - **High-fare probability** (top 20% fare classifier)
  - Supports **optional/unknown distance** and either **weekday** or **specific date**
- **Cross-City Batch Comparison (`POST /predict/batch`)**: Compare predicted fares across all 5 ride datasets side-by-side with a visual bar chart and table.
- **Delhi Official Rate Card (`POST /predict/delhi-rate-card`)**: Exact deterministic fares fitted from the Delhi Notification 2023 tariff schedule for **Auto Rickshaw**, **Non-AC Taxi**, and **AC Taxi** (held-out R² = 1.000).
- **Modern Responsive UI**: Clean blue-and-white interface with live backend status, input validation, loading indicators, session prediction history, and mobile support.

---

## Project Structure

```text
cab_bike_auto_fare_prediction/
├── app.py                   # Flask server & REST API endpoints
├── train_and_save.py        # Training script that produces models/*.pkl
├── fetch_client.py          # Standalone Python API client example
├── requirements.txt         # Pinned Python dependencies
├── Procfile                 # Process definition for Render/Gunicorn
├── render.yaml              # Render Blueprint deployment config
├── .python-version          # Python 3.13.9 version pin for Render
├── models/
│   ├── fare_model.pkl       # Point fare prediction model
│   ├── fare_q10.pkl         # 10th percentile quantile model
│   ├── fare_q90.pkl         # 90th percentile quantile model
│   ├── high_fare_clf.pkl    # High-fare probability classifier
│   ├── delhi_rate_card.pkl  # Official Delhi tariff parameters
│   └── metadata.pkl         # Allowed categories, feature order, metrics
├── templates/
│   └── index.html           # Main SmartRide web interface
└── static/
    ├── css/style.css        # Responsive blue-and-white theme
    └── js/app.js            # Validation, Fetch API calls & rendering
```

---

## Run Locally

### 1. Clone the repository
```bash
git clone https://github.com/Rider-04/cab_bike_auto_fare_prediction.git
cd cab_bike_auto_fare_prediction
```

### 2. Create a virtual environment & install dependencies
```bash
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
```

### 3. Start the Flask application
```bash
python app.py
```

Open **http://localhost:5000** in your browser.

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | SmartRide web interface |
| `GET` | `/api` | JSON API directory |
| `GET` | `/health` | Server status and scikit-learn version check |
| `GET` | `/meta` | Allowed inputs, hold-out metrics, Delhi vehicles & notes |
| `POST` | `/predict` | Single ride ML prediction |
| `POST` | `/predict/batch` | Batch predictions (`{"rides": [...]}` up to 1,000 rides) |
| `POST` | `/predict/delhi-rate-card` | Official Delhi rate card fare |

---

## Deploy on Render

1. Push the updated repository to GitHub (`https://github.com/Rider-04/cab_bike_auto_fare_prediction`).
2. Sign in to [Render](https://render.com) and click **New → Blueprint** (or **New → Web Service**).
3. Connect the GitHub repository.
   - If using **Blueprint**, Render automatically reads `render.yaml`.
   - If creating a **Web Service** manually, use:
     - **Runtime:** Python 3
     - **Build Command:** `pip install -r requirements.txt`
     - **Start Command:** `gunicorn app:app --bind 0.0.0.0:$PORT --workers 2 --timeout 120`
     - **Environment Variable:** `PYTHON_VERSION=3.13.9`
     - **Health Check Path:** `/health`
4. Click **Deploy Web Service** and open the generated `https://<your-service>.onrender.com` URL.

> Note: Render's free tier spins down when idle; the first request after sleep may take ~30–60 seconds.

---

## Model Performance Summary (Hold-Out Test Set)

- **Clean training rows:** 376,725 (pooled passenger rides)
- **Pooled Test R²:** 0.2715 (0.465 on rain + sunny rows only)
- **Mean Absolute Error (MAE):** ₹277.9
- **80% Interval Coverage:** 79.8% (mean width ₹842)
- **High-Fare ROC-AUC:** 0.750
- **Delhi Official Rate Card Test R²:** 1.000 (deterministic tariff)

---

## Author

**Parth Sharma**  
Data Scientist | ML/AI Enthusiast  
[LinkedIn](https://linkedin.com/in/parthsharma-dsxpert) · [Portfolio](https://parth-portfolio-virid.vercel.app)

---

## License

See [LICENSE](LICENSE) file.
