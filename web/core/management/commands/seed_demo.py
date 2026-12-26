"""Load demo data: one HR admin, three joiners at different stages, and sample materials + quizzes.

Opt-in only (never run by the entrypoint). Idempotent: users and materials are matched by
username / title, so re-running refreshes progress without duplicating anything.
Sample PDF and PNG files are generated here, so the repo carries no binary fixtures.
"""
import os
import secrets
import struct
import zlib
from datetime import timedelta

from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from core.models import Choice, JoinerProgress, Material, Question, Quiz

ADMIN = ("demo-admin", "Hana", "Reyes", "hr@example.com")
JOINERS = [
    ("alice", "Alice", "Tan", "alice@example.com"),
    ("ben", "Ben", "Okafor", "ben@example.com"),
    ("chloe", "Chloe", "Martin", "chloe@example.com"),
]
DEMO_USERNAMES = {ADMIN[0], *(j[0] for j in JOINERS)}

WELCOME_PAGES = [
    ["Welcome to Acme Demo Co.", "", "This is sample onboarding content for the demo.",
     "Scroll to the last page to unlock Mark complete."],
    ["Your first week", "", "Day 1: laptop, badge and accounts.", "Day 2: meet your team and buddy.",
     "Day 3-5: work through this checklist."],
    ["Who to ask", "", "HR questions: hr@example.com", "IT help desk: it@example.com", "", "That's it - welcome aboard!"],
]
HANDBOOK_PAGES = [
    ["Employee handbook (summary)", "", "Working hours: 9:00 - 18:00, flexible core hours 10:00 - 16:00.",
     "Annual leave: 14 days, requested through your manager."],
    ["Expenses", "", "Submit receipts within 30 days.", "Travel must be pre-approved."],
]
SECURITY_PAGES = [
    ["Passwords", "", "Use a password manager and a unique password per site.",
     "Turn on multi-factor authentication everywhere it is offered."],
    ["Phishing", "", "Check the sender address and hover links before clicking.",
     "Never enter your password from an emailed link.", "Report suspicious mail to it@example.com."],
]

# (title, chapter, type, locked, extra fields, quiz questions [(text, [choices], correct index)])
# The first choice is always the correct one: the static demo tells its visitors so (demo/build.py).
MATERIALS = [
    ("Welcome to Acme Demo Co.", 1, Material.PDF, False, {"pdf": WELCOME_PAGES}, None),
    ("Office floor plan", 1, Material.IMAGE, False,
     {"png": True, "description": "Floor plan with reception, open-plan desks, two meeting rooms and a pantry."}, None),
    ("Meet the team (video)", 1, Material.VIDEO, False,
     {"url": "https://www.youtube.com/watch?v=aqz-KE-bpKQ"}, None),
    ("Employee handbook check", 1, Material.PDF, True, {"pdf": HANDBOOK_PAGES}, [
        ("What are the flexible core hours?", ["10:00 - 16:00", "9:00 - 18:00", "There are none"], 0),
        ("How many days of annual leave do you get?", ["14", "10", "21"], 0),
        ("Receipts must be submitted within…", ["30 days", "7 days", "90 days"], 0),
    ]),
    ("Passwords & phishing basics", 2, Material.PDF, False, {"pdf": SECURITY_PAGES}, [
        ("What should you use to manage passwords?", ["A password manager", "A notebook", "The same password everywhere"], 0),
        ("An email link asks for your password. You…", ["Report the email", "Enter it quickly", "Reply with it"], 0),
        ("MFA should be turned on…", ["Wherever it is offered", "Only for email", "Never"], 0),
        ("Before clicking a link, you should…", ["Hover to check the address", "Forward it to a friend", "Click twice"], 0),
    ]),
    ("Phishing explained (further reading)", 2, Material.LINK, False, {"url": "https://en.wikipedia.org/wiki/Phishing"}, None),
]


def make_pdf(pages):
    """A minimal valid multi-page PDF with Helvetica text lines."""
    def esc(s):
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    n = len(pages)
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>"]
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(n))
    objs.append(f"<< /Type /Pages /Kids [{kids}] /Count {n} >>".encode())
    font_id = 3 + 2 * n
    for i, lines in enumerate(pages):
        ops = ["BT", "/F1 24 Tf", "72 720 Td", f"({esc(lines[0])}) Tj", "/F1 14 Tf"]
        ops += [f"0 -26 Td ({esc(line)}) Tj" for line in lines[1:]]
        ops.append("ET")
        stream = "\n".join(ops).encode("latin-1")
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                    f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {4 + 2 * i} 0 R >>".encode())
        objs.append(b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream")
    objs.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for num, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % num + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    return bytes(out)


def make_png(width=640, height=360):
    """A simple 'floor plan': warm background with labelled-looking room blocks (no text)."""
    bg, wall = (250, 243, 234), (120, 98, 80)
    rooms = [  # (x0, y0, x1, y1, colour)
        (20, 20, 220, 160, (244, 196, 160)),   # reception
        (240, 20, 620, 220, (200, 222, 205)),  # open-plan desks
        (20, 180, 220, 340, (196, 210, 236)),  # meeting room 1
        (240, 240, 420, 340, (196, 210, 236)),  # meeting room 2
        (440, 240, 620, 340, (240, 222, 170)),  # pantry
    ]
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # filter: none
        for x in range(width):
            px = bg
            for x0, y0, x1, y1, colour in rooms:
                if x0 <= x < x1 and y0 <= y < y1:
                    edge = x - x0 < 3 or x1 - x < 4 or y - y0 < 3 or y1 - y < 4
                    px = wall if edge else colour
                    break
            raw += bytes(px)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


class Command(BaseCommand):
    help = "Load demo users, materials, quizzes and progress (idempotent, opt-in)."

    def add_arguments(self, parser):
        parser.add_argument("--password", help="Password for the demo accounts (default: $DEMO_PASSWORD, else random).")
        parser.add_argument("--force", action="store_true",
                            help="Seed even if non-demo users exist (adds demo logins to a real install).")

    def handle(self, *args, **opts):
        # Guard: demo accounts with a shared password must not land in a real deployment by accident.
        others = User.objects.exclude(username__in=DEMO_USERNAMES)
        if others.exists() and not opts["force"]:
            raise CommandError(f"{others.count()} non-demo user(s) exist; refusing to add demo logins. Use --force to override.")

        password = opts["password"] or os.environ.get("DEMO_PASSWORD")
        generated = not password
        if generated:
            password = secrets.token_urlsafe(12)
        else:
            try:
                validate_password(password)
            except ValidationError as err:
                raise CommandError("Password rejected: " + " ".join(err.messages))

        with transaction.atomic():
            created_users = self._users(password)
            materials = self._materials()
            self._progress(materials)

        self.stdout.write(self.style.SUCCESS(f"Demo data ready: {len(materials)} materials, {len(JOINERS)} joiners."))
        self.stdout.write("  Joiner site: /         joiners: alice (all done), ben (part-way), chloe (not started)")
        self.stdout.write("  Admin:       /admin/   staff:   demo-admin")
        if created_users and (generated or opts["password"]):
            self.stdout.write(f"  Password for new demo accounts ({', '.join(created_users)}): {password}")
        elif created_users:
            self.stdout.write(f"  New demo accounts ({', '.join(created_users)}) use $DEMO_PASSWORD.")
        else:
            self.stdout.write("  Existing demo accounts kept their passwords.")

    def _users(self, password):
        created = []
        for (username, first, last, email), staff in [(ADMIN, True), *((j, False) for j in JOINERS)]:
            user, new = User.objects.get_or_create(
                username=username,
                defaults={"first_name": first, "last_name": last, "email": email, "is_staff": staff, "is_superuser": staff},
            )
            if new:
                user.set_password(password)
                user.save()
                created.append(username)
        return created

    def _materials(self):
        result = {}
        for title, chapter, mtype, locked, extra, questions in MATERIALS:
            material = Material.objects.filter(title=title).first()
            if material is None:
                material = Material(title=title, chapter=chapter, type=mtype, locked=locked,
                                    url=extra.get("url", ""), description=extra.get("description", ""))
                slug = title.lower().split(" (")[0].replace(" & ", "-").replace(" ", "-").replace(".", "")
                if "pdf" in extra:
                    material.file = ContentFile(make_pdf(extra["pdf"]), name=f"{slug}.pdf")
                elif "png" in extra:
                    material.file = ContentFile(make_png(), name=f"{slug}.png")
                material.full_clean()
                material.save()
                if questions:
                    quiz = Quiz.objects.create(material=material, pass_mark=80)
                    for order, (text, choices, correct) in enumerate(questions):
                        q = Question.objects.create(quiz=quiz, text=text, order=order)
                        Choice.objects.bulk_create(
                            Choice(question=q, text=c, is_correct=(i == correct)) for i, c in enumerate(choices)
                        )
            result[title] = material
        return result

    def _progress(self, m):
        now = timezone.now()
        done = JoinerProgress.COMPLETED
        viewed = JoinerProgress.VIEWED
        # username -> {title: (status, score, passed, days_ago)}
        stories = {
            "alice": {
                "Welcome to Acme Demo Co.": (done, None, None, 6),
                "Office floor plan": (done, None, None, 6),
                "Meet the team (video)": (done, None, None, 5),
                "Employee handbook check": (done, 100, True, 5),
                "Passwords & phishing basics": (done, 100, True, 4),
                "Phishing explained (further reading)": (done, None, None, 4),
            },
            "ben": {
                "Welcome to Acme Demo Co.": (done, None, None, 2),
                "Office floor plan": (viewed, None, None, 2),  # keeps the handbook quiz locked for Ben
                "Meet the team (video)": (done, None, None, 1),
                "Passwords & phishing basics": (viewed, 50, False, 1),  # failed first attempt
            },
            "chloe": {},
        }
        for username, rows in stories.items():
            user = User.objects.get(username=username)
            JoinerProgress.objects.filter(user=user).exclude(material__title__in=rows).delete()
            for title, (status, score, passed, days_ago) in rows.items():
                when = now - timedelta(days=days_ago)
                JoinerProgress.objects.update_or_create(
                    user=user, material=m[title],
                    defaults={
                        "status": status, "score": score, "passed": passed,
                        "submitted_at": when if score is not None else None,
                        "completed_at": when if status == done else None,
                    },
                )
