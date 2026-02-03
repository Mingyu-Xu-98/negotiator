# Deal Dojo - Real-time Negotiation Simulator

A web application to practice negotiation skills from two classic books:
- **"Secrets of Power Negotiating"** (Roger Dawson)
- **"Getting to Yes"** (Harvard)

## Features

- **Split-screen "Financial Terminal" interface** - Dark mode with monospace fonts
- **Two negotiation scenarios:**
  - Buying a Used Car
  - Salary Negotiation
- **Real-time AI opponent** - Responds dynamically to your messages
- **Live HUD metrics:**
  - Deal Value Meter
  - Relationship Thermometer
  - Analysis Log with skill citations and mentor tips

## Tech Stack

- **Backend:** FastAPI (Python 3.10+)
- **Templating:** Jinja2
- **Styling:** Tailwind CSS (via CDN)
- **Interactivity:** Vanilla JavaScript

## Project Structure

```
.
├── app.py                 # FastAPI application with negotiation logic
├── templates/
│   └── index.html        # Main page template
├── static/
│   └── app.js            # Frontend JavaScript
└── requirements.txt      # Python dependencies
```

## Installation

1. Create a virtual environment:
```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

2. Install dependencies:
```bash
pip install -r requirements.txt
```

3. Run the application:
```bash
uvicorn app:app --reload
```

4. Open your browser to:
```
http://localhost:8000
```

## How to Use

1. **Select a scenario** from the dropdown menu (Car Deal or Salary Negotiation)
2. **Type your response** to the opponent and press Enter or click SEND
3. **Watch the HUD** update in real-time:
   - The Deal Value Meter shows your progress toward the target price
   - The Relationship Thermometer shows rapport with your opponent
   - The Analysis Log provides skill citations and mentor tips
4. **Reset** at any time to start over or try a different scenario

## Negotiation Skills Referenced

### From "Secrets of Power Negotiating":
- The Flinch
- The Reluctant Buyer/Seller
- The Higher Authority
- The Decoy Issue
- Never Say Yes

### From "Getting to Yes":
- Separate People from Problem
- Focus on Interests, Not Positions
- Invent Options for Mutual Gain
- Use Objective Criteria
- Know Your BATNA

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Main application page |
| `/api/scenarios` | GET | List all scenarios |
| `/api/scenario/{id}` | GET | Get specific scenario |
| `/api/negotiate` | POST | Process negotiation message |
| `/api/reset` | POST | Reset negotiation state |
| `/api/state` | GET | Get current state |
| `/api/skills` | GET | Get all negotiation skills |

## License

MIT
