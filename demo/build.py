"""Build the static demo in dist/ from the real app.

Runs the Django project in ../web on a throwaway in-memory database, loads seed_demo, requests every
joiner page in every state and saves the result as plain files. Nothing in ../web is changed.
See README.md in this folder.
"""
import io
import itertools
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB, SRC, DIST, WORK = HERE.parent / "web", HERE / "src", HERE / "dist", HERE / ".build"
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE), str(WEB)]
os.environ["DJANGO_SETTINGS_MODULE"] = "demo_settings"

NOTE = "Demo with sample data. The full app runs on Django, PostgreSQL and MinIO."
TIP = "Demo tip: the first choice is always the correct answer."  # true for every quiz in seed_demo
# In the page itself, because the host is unknown. It must come before the scripts and styles it controls.
META = """
  <meta name="robots" content="noindex">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; worker-src 'self'; \
style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src https://www.youtube.com https://en.wikipedia.org; \
object-src 'none'; base-uri 'self'; form-action 'self'">"""
VISITOR = "ben"  # seed_demo's part-way joiner
NOT_STARTED, VIEWED, COMPLETED, LOCKED = "not_started", "viewed", "completed", "locked"


def one(pattern, html, group=0):
    """The only match of pattern. Stops the build when the app's templates no longer look as expected."""
    found = list(re.finditer(pattern, html, re.S))
    if len(found) != 1:
        raise SystemExit(f"build.py: expected exactly one match, found {len(found)}: {pattern}")
    return found[0].group(group)


def swap(pattern, new, html):
    return html.replace(one(pattern, html), new)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.replace("\r\n", "\n"), encoding="utf-8", newline="\n")


def copy(source, target):
    """Copy a file. Text always gets LF endings, so a rebuild gives the same bytes on every computer."""
    if source.suffix in (".js", ".mjs", ".css", ".svg"):
        write(target, source.read_text(encoding="utf-8"))
    else:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)


class App:
    """The real app, seen by the visitor's joiner account."""

    def __init__(self):
        import django
        django.setup()
        from django.contrib.auth.models import User
        from django.core.management import call_command
        from django.test import Client
        from django.test.utils import setup_test_environment
        from core.models import JoinerProgress, Material

        setup_test_environment()  # keeps each response's template context, used by parity()
        call_command("migrate", verbosity=0)
        call_command("seed_demo", stdout=io.StringIO())
        self.Progress, self.Material = JoinerProgress, Material
        self.user = User.objects.get(username=VISITOR)
        self.materials = list(Material.objects.filter(is_active=True).order_by("chapter", "created_at"))
        self.start = self.progress()
        self.anonymous, self.client = Client(), Client()
        self.client.force_login(self.user)

    def progress(self):
        rows = self.Progress.objects.filter(user=self.user).order_by("material_id")
        return {p.material_id: {"status": p.status, "score": p.score, "passed": p.passed} for p in rows}

    def set(self, progress):
        self.Progress.objects.filter(user=self.user).delete()
        self.Progress.objects.bulk_create(
            self.Progress(user=self.user, material_id=pk, **row) for pk, row in progress.items())

    def get(self, path, client=None):
        response = (client or self.client).get(path)
        if response.status_code != 200:
            raise SystemExit(f"build.py: {path} answered {response.status_code}")
        return response.content.decode()

    def quiz_answers(self, material):
        """{question id: id of the correct choice}"""
        return {q.id: q.choices.get(is_correct=True).id for q in material.quiz.questions.all()}


def state(status, score=None, passed=None):
    return {"status": status, "score": score, "passed": passed}


def page(html, path, kind, material="", templates=()):
    """Turn a page of the app into a file of the demo. templates: [(attributes, html)]"""
    root = "../" * path.count("/") or "./"
    html = re.sub(r'\s*<input type="hidden" name="csrfmiddlewaretoken"[^>]*>', "", html)
    html = html.replace('<form method="post" action="/logout/"', '<form data-action="logout"')
    html = re.sub(r'<form method="post" action="/material/\d+/complete/"', '<form data-action="complete"', html)
    html = html.replace(" allow-presentation", "")  # Safari doesn't know it and logs an error on every page with a frame
    html = swap(r'<html lang="en">', f'<html lang="en" class="demo-pending" data-root="{root}">', html)
    html = swap(r"<body>", f'<body data-page="{kind}" data-material="{material}">', html)
    html = swap(r'<meta charset="utf-8">', '<meta charset="utf-8">' + META, html)
    html = swap(r"</head>", """\
  <link rel="icon" href="/demo/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/demo/demo.css">
  <noscript><style>.demo-pending .wrap{visibility:visible;animation:none}</style></noscript>
  <script type="module" src="/demo/demo.js"></script>
</head>""", html)
    extra = "".join(f"<template {attributes}>\n{content}\n</template>\n" for attributes, content in templates)
    html = swap(r"</body>", f"""\
<footer class="demo-note">
  <p>{NOTE}</p>
  <noscript><p>This demo needs JavaScript.</p></noscript>
  <button class="btn ghost sm" type="button" data-reset>Reset demo</button>
</footer>
{extra}</body>""", html)
    html = re.sub(r'="/(?!/)', f'="{root}', html)  # any address: every link is relative to its page
    write(DIST / path, "\n".join(line.rstrip() for line in html.splitlines() if line.strip()) + "\n")


def build_pages(app):
    ids = [m.id for m in app.materials]
    everything = {pk: state(COMPLETED) for pk in ids}

    app.set(everything)
    home = app.get("/")
    chip_pattern = r'<span class="chip">(.*?)</span>\s*<form'
    congrats = ('id="t-congrats"', one(r'<dialog id="congrats".*?</dialog>', home))
    chip_done = ('id="t-chip-done"', one(chip_pattern, home, 1))

    def row(pk, progress):
        app.set(progress)
        rows = re.findall(r"<li>.*?</li>", "".join(re.findall(r'<ul class="cl-rows">(.*?)</ul>', app.get("/"), re.S)), re.S)
        if len(rows) != len(ids):
            raise SystemExit(f"build.py: expected {len(ids)} checklist rows, found {len(rows)}")
        return rows[ids.index(pk)]

    rows = []
    for m in app.materials:
        others = {pk: s for pk, s in everything.items() if pk != m.id}
        for status in (NOT_STARTED, VIEWED, COMPLETED):
            rows.append((f'data-row="{m.id}" data-status="{status}"', row(m.id, {**others, m.id: state(status)})))
        if m.locked:
            rows.append((f'data-row="{m.id}" data-status="{LOCKED}"', row(m.id, {})))

    app.set(app.start)
    page(app.get("/"), "index.html", "checklist", templates=[chip_done, congrats, *rows])

    login = app.get("/login/", app.anonymous)
    arrow = one(r'type="submit">Log in(<svg.*?</svg>)</button>', login, 1)
    login = swap(r'<form method="post" id="login-form".*?</form>', f"""\
<form id="login-form" class="login-form" data-action="start">
      <h2>Try the demo</h2>
      <p class="login-hint">No account needed. Your progress stays in this browser.</p>
      <button class="btn primary" type="submit">Start the demo{arrow}</button>
    </form>""", login)
    login = swap(r'<script src="/static/js/login\.js" defer></script>', "", login)
    page(login, "login/index.html", "login")

    for m in app.materials:
        url, others = f"/material/{m.id}/", {pk: s for pk, s in everything.items() if pk != m.id}
        dock = r'<div class="mt-dock".*?\n  </div>'
        app.set({**others, m.id: state(COMPLETED)})
        done = app.get(url)
        app.set({**others, m.id: state(VIEWED)})
        viewed = app.get(url)
        one(dock, viewed), one(r'<span class="tag todo">In progress</span>', viewed)  # demo.js replaces these two
        page(viewed, f"material/{m.id}/index.html", "material", m.id, [
            chip_done,
            ('id="t-done-tag"', one(r'<span class="tag done">.*?</span>', done)),
            ('id="t-done-dock"', one(dock, done)),
        ])
        if hasattr(m, "quiz"):
            card = r'<div class="card center".*?\n  </div>'
            quiz = app.get(url + "quiz/")
            intro = one(r"<p[^>]*>Choose one answer per question\.</p>", quiz)
            quiz = quiz.replace(intro, f'{intro}\n    <p class="demo-tip">{TIP}</p>')
            # In the page itself: a browser may still hold a data.js from before the questions changed.
            answers = json.dumps(app.quiz_answers(m))
            quiz = swap(r'<form method="post">', f"<form data-action=\"quiz\" data-answers='{answers}'>", quiz)
            failed = app.client.post(url + "quiz/", {}).content.decode()
            right = {f"q{q}": c for q, c in app.quiz_answers(m).items()}
            passed = app.client.post(url + "quiz/", right).content.decode()
            page(quiz, f"material/{m.id}/quiz/index.html", "quiz", m.id,
                 [chip_done, ('id="t-pass"', one(card, passed)), ('id="t-fail"', one(card, failed))])


def build_data(app):
    materials = [{
        "id": m.id, "chapter": m.chapter, "locked": m.locked,
        "quiz": {"passMark": m.quiz.pass_mark, "answers": app.quiz_answers(m)} if hasattr(m, "quiz") else None,
    } for m in app.materials]
    write(DIST / "demo/data.js", "// Generated by build.py from the app's seed_demo command.\n"
          f"export const MATERIALS = {json.dumps(materials, indent=2)};\n"
          f"export const START = {json.dumps(app.start, indent=2)};\n")


def parity(app):
    """Django's own answers for every lock and quiz case. test/parity.test.mjs compares rules.js with them."""
    ids = [m.id for m in app.materials]
    locks = []
    for size in range(len(ids) + 1):
        for done in itertools.combinations(ids, size):
            locks.append({"completed": done, "locked": sorted(app.Material.locked_ids(app.materials, set(done)))})
    quizzes = []
    for m in (m for m in app.materials if hasattr(m, "quiz")):
        unlocked = {o.id: state(COMPLETED) for o in app.materials if o.id != m.id and not hasattr(o, "quiz")}
        questions = {q.id: [c.id for c in q.choices.all()] for q in m.quiz.questions.all()}

        def ask(choices, before=None):
            app.set({**unlocked, **({m.id: before} if before else {})})
            answers = dict(zip(questions, choices))
            result = app.client.post(f"/material/{m.id}/quiz/", {f"q{q}": c for q, c in answers.items()}).context
            quizzes.append({"material": m.id, "before": before, "answers": answers, "score": result["score"],
                            "passed": result["passed"], "saved": app.progress()[m.id]})

        for choices in itertools.product(*questions.values()):
            ask(choices)
        ask([], before=state(COMPLETED, 100, True))  # a failed retake after a pass
    write(WORK / "parity.json", json.dumps({"locks": locks, "quizzes": quizzes}))


def copy_files():
    for name in ("fonts/bricolage.woff2", "fonts/inter.woff2", "js/checklist.js", "js/material.js",
                 "vendor/pdf.min.mjs", "vendor/pdf.worker.min.mjs"):
        copy(WEB / "static" / name, DIST / "static" / name)
    for source in (WORK / "media/materials").iterdir():
        copy(source, DIST / "media/materials" / source.name)
    for source in SRC.iterdir():
        copy(source, DIST / "demo" / source.name)


def build_css():
    """The same Tailwind input and version as web/Dockerfile, through npm instead of the Linux binary."""
    css = WORK / "css-src"  # inside demo/, so `@import "tailwindcss"` finds node_modules
    for folder in ("assets", "templates", "core/templates", "static/js"):
        shutil.copytree(WEB / folder, css / folder)
    subprocess.run(["node", str(HERE / "node_modules/@tailwindcss/cli/dist/index.mjs"), "--minify",
                    "-i", str(css / "assets/tailwind.css"), "-o", str(WORK / "app.css")],
                   check=True, cwd=HERE, capture_output=True)
    copy(WORK / "app.css", DIST / "static/css/app.css")


def main():
    for folder in (DIST, WORK):  # both hold only this script's output
        shutil.rmtree(folder, ignore_errors=True)
    app = App()
    build_pages(app)
    build_data(app)
    parity(app)
    copy_files()
    build_css()
    files = [f for f in DIST.rglob("*") if f.is_file()]
    print(f"Built {len(files)} files, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB, in {DIST}")


if __name__ == "__main__":
    main()
