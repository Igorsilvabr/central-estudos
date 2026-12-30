import re
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

BASE = Path(__file__).parent
DB = BASE / "estudos.db"

# A mesma lista existe no script.js
SUBJECTS = ["Matemática", "Gramática", "Redação", "Interpretação de Texto", "Inglês",
            "História da Arte", "História do Brasil", "História Geral",
            "Biologia", "Química", "Física"]

app = Flask(__name__)


def connect():
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init_db():
    with closing(connect()) as con, con:
        con.executescript("""
        CREATE TABLE IF NOT EXISTS daily_records (
            id INTEGER PRIMARY KEY,
            date TEXT NOT NULL UNIQUE,
            studied INTEGER NOT NULL,
            hours REAL NOT NULL,
            questions INTEGER NOT NULL,
            correct INTEGER NOT NULL,
            rating INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS daily_subjects (
            record_id INTEGER NOT NULL REFERENCES daily_records(id) ON DELETE CASCADE,
            subject TEXT NOT NULL,
            PRIMARY KEY (record_id, subject)
        );
        CREATE TABLE IF NOT EXISTS month_notes (
            month TEXT PRIMARY KEY,
            notes TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS manual_subjects (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            q INTEGER NOT NULL,
            c INTEGER NOT NULL
        );
        """)
        # Atualiza bancos da etapa anterior sem apagar nada
        cols = {r["name"] for r in con.execute("PRAGMA table_info(daily_subjects)")}
        for col, kind in (("hours", "REAL"), ("questions", "INTEGER"), ("correct", "INTEGER")):
            if col not in cols:
                con.execute(f"ALTER TABLE daily_subjects ADD COLUMN {col} {kind} NOT NULL DEFAULT 0")


def clean_details(data, day, subjects):
    """Valida a distribuição por matéria. Ela pode ser parcial, mas nunca passar do total do dia."""
    details = {}
    for name in subjects:
        x = (data.get("details") or {}).get(name) or {}
        item = {"hours": float(x.get("hours") or 0), "questions": int(x.get("questions") or 0),
                "correct": int(x.get("correct") or 0)}
        if not (0 <= item["hours"] <= 24 and 0 <= item["correct"] <= item["questions"]):
            raise ValueError(f"Confira horas, questões e acertos de {name}.")
        details[name] = item
    total = {k: sum(i[k] for i in details.values()) for k in ("hours", "questions", "correct")}
    if (total["hours"] > day["hours"] + 0.001 or total["questions"] > day["questions"]
            or total["correct"] > day["correct"]
            or total["questions"] - total["correct"] > day["questions"] - day["correct"]):
        raise ValueError("A soma das matérias não combina com o total do dia (horas, questões, acertos ou erros).")
    return details


def clean_day(data):
    """Valida o registro. Levanta ValueError se algo estiver errado."""
    d = {"studied": 1 if data.get("studied") else 0,
         "hours": float(data.get("hours") or 0),
         "questions": int(data.get("questions") or 0),
         "correct": int(data.get("correct") or 0),
         "rating": int(data.get("rating") or 0)}
    subjects = data.get("subjects") or []
    if not 0 <= d["hours"] <= 24:
        raise ValueError("As horas devem ficar entre 0 e 24.")
    if not 0 <= d["correct"] <= d["questions"]:
        raise ValueError("Os acertos não podem ser negativos nem maiores que as questões.")
    if not 0 <= d["rating"] <= 5:
        raise ValueError("A nota deve ficar entre 0 e 5.")
    if any(s not in SUBJECTS for s in subjects):
        raise ValueError("Matéria desconhecida.")
    return d, set(subjects)


def write_day(con, day, data):
    date.fromisoformat(day)  # recusa datas inválidas
    d, subjects = clean_day(data)
    details = clean_details(data, d, subjects)
    # Se a data já existe, atualiza em vez de duplicar
    con.execute("""
        INSERT INTO daily_records (date, studied, hours, questions, correct, rating)
        VALUES (:date, :studied, :hours, :questions, :correct, :rating)
        ON CONFLICT(date) DO UPDATE SET studied=excluded.studied, hours=excluded.hours,
            questions=excluded.questions, correct=excluded.correct, rating=excluded.rating
    """, {**d, "date": day})
    record_id = con.execute("SELECT id FROM daily_records WHERE date=?", (day,)).fetchone()["id"]
    con.execute("DELETE FROM daily_subjects WHERE record_id=?", (record_id,))
    con.executemany("INSERT INTO daily_subjects (record_id, subject, hours, questions, correct) "
                    "VALUES (?, ?, ?, ?, ?)",
                    [(record_id, s, x["hours"], x["questions"], x["correct"]) for s, x in details.items()])


@app.errorhandler(ValueError)
def invalid(error):
    return jsonify(error=str(error)), 400


@app.get("/")
def home():
    return send_from_directory(BASE, "index.html")


# Só estes dois arquivos são públicos (o banco não fica exposto)
@app.get("/<any('style.css', 'script.js'):name>")
def asset(name):
    return send_from_directory(BASE, name)


@app.get("/api/data")
def get_data():
    months = {}

    def month(key):
        return months.setdefault(key, {"days": {}, "notes": ""})

    with closing(connect()) as con:
        for r in con.execute("SELECT * FROM daily_records"):
            names = {x["subject"]: {k: x[k] for k in ("hours", "questions", "correct")}
                     for x in con.execute("SELECT * FROM daily_subjects WHERE record_id=?", (r["id"],))}
            month(r["date"][:7])["days"][str(int(r["date"][8:]))] = {
                "studied": bool(r["studied"]), "hours": r["hours"],
                "questions": r["questions"], "correct": r["correct"],
                "rating": r["rating"], "subjects": [s for s in SUBJECTS if s in names], "details": names}
        for r in con.execute("SELECT * FROM month_notes"):
            month(r["month"])["notes"] = r["notes"]
        manual = [dict(r) for r in con.execute("SELECT name, q, c FROM manual_subjects ORDER BY id")]
    return jsonify(months=months, subjects=manual)


@app.get("/api/backup")
def backup():
    response = get_data()
    name = f"central-estudos-{date.today().isoformat()}.json"
    response.headers["Content-Disposition"] = f"attachment; filename={name}"
    return response


@app.errorhandler(KeyError)
@app.errorhandler(TypeError)
@app.errorhandler(AttributeError)
def bad_format(error):
    return jsonify(error="Dados em formato inválido."), 400


@app.put("/api/days/<day>")
def save_day(day):
    with closing(connect()) as con, con:
        write_day(con, day, request.get_json())
    return jsonify(ok=True)


@app.put("/api/notes/<month>")
def save_notes(month):
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise ValueError("Mês inválido.")
    with closing(connect()) as con, con:
        con.execute("INSERT OR REPLACE INTO month_notes VALUES (?, ?)",
                    (month, str(request.get_json().get("notes", ""))))
    return jsonify(ok=True)


@app.post("/api/subjects")
def add_subject():
    data = request.get_json()
    name = str(data.get("name", "")).strip()
    q, c = int(data.get("q") or 0), int(data.get("c") or 0)
    if not name or not 0 <= c <= q:
        raise ValueError("Confira o nome, as questões e os acertos.")
    with closing(connect()) as con, con:
        con.execute("INSERT INTO manual_subjects (name, q, c) VALUES (?, ?, ?)", (name, q, c))
    return jsonify(ok=True)


@app.post("/api/import")
def import_old():
    """Traz os dados antigos do localStorage sem sobrescrever o que já está no banco."""
    data = request.get_json()
    with closing(connect()) as con, con:
        for key, md in data.get("months", {}).items():
            for n, d in md.get("days", {}).items():
                day = f"{key}-{int(n):02d}"
                if not con.execute("SELECT 1 FROM daily_records WHERE date=?", (day,)).fetchone():
                    write_day(con, day, d)
            if md.get("notes"):
                con.execute("INSERT OR IGNORE INTO month_notes VALUES (?, ?)", (key, md["notes"]))
        for s in data.get("subjects", []):
            row = (s["name"], s["q"], s["c"])
            if not con.execute("SELECT 1 FROM manual_subjects WHERE name=? AND q=? AND c=?", row).fetchone():
                con.execute("INSERT INTO manual_subjects (name, q, c) VALUES (?, ?, ?)", row)
    return jsonify(ok=True)


init_db()

if __name__ == "__main__":
    app.run(debug=True)
