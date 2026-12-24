# -*- coding: utf-8 -*-
import json, os, re

ROOT = r"C:\Users\Acer\Documents\GitHub\dimono39.github.io"
DATA = os.path.join(ROOT, "_ktp_work", "data")


def load(name):
    return json.load(open(os.path.join(DATA, name), encoding="utf-8"))


def clean(text, fixes=None):
    text = " ".join(text.split())
    if fixes:
        for old, new in fixes.items():
            text = text.replace(old, new)
    if text.endswith(".") and not text.endswith("…"):
        text = text[:-1].rstrip()
    return text


FG14_FIXES = {
    "Винни-пух": "Винни-Пух",
    "Корень часть растения": "Корень – часть растения",
    "Хлеб, всему голова": "Хлеб – всему голова",
    "Волшебный Магнит": "Волшебный магнит",
    "Наследство, вклад выигрыш": "Наследство, вклад, выигрыш",
}

FG59_FIXES = {
    "Что такое налоги ь?": "Что такое налоги?",
    "Геометрические задачи на построения и на изучение свойств фигур": "Геометрические задачи на построение и на изучение свойств фигур",
    "Модель солнечной системы": "Модель Солнечной системы",
    "Комплексные задания «Футбол и дружба»": "Комплексное задание «Футбол и дружба»",
}


def plain_group(name, topics):
    return {
        "name": name,
        "hours": sum(int(t["hours"]) for t in topics),
        "topics": [{"topic": clean(t["topic"]), "hours": int(t["hours"])} for t in topics],
    }


plans = []

# 1. «Разговоры о важном»
r14 = load("razgovory_1_4.json")
r5 = load("razgovory_5.json")
r69 = load("razgovory_6_9.json")
for cls in ["1", "2", "3", "4"]:
    plans.append({
        "program": "Разговоры о важном",
        "class": cls,
        "source": "Рабочая программа курса внеурочной деятельности Разговоры о важном  1-4.docx",
        "groups": [plain_group(None, r14)],
    })
plans.append({
    "program": "Разговоры о важном",
    "class": "5",
    "source": "Рабочая программа внеурочной деятельности Разговоры о важном.docx",
    "groups": [plain_group(None, r5)],
})
for cls in ["6", "7", "8", "9"]:
    plans.append({
        "program": "Разговоры о важном",
        "class": cls,
        "source": "Рабочая программа внеурочной деятельности Разговоры о важном.docx",
        "groups": [plain_group(None, r69)],
    })

# 2. «Орлята России» (1, 2, 3 и 4 классы; в программе 3–4 классы общие)
orl = load("orlyata_clean.json")
orl_by_class = {"1": orl["1"], "2": orl["2"], "3": orl["3-4"], "4": orl["3-4"]}
for cls in ["1", "2", "3", "4"]:
    groups = []
    for mod in orl_by_class[cls]:
        groups.append({
            "name": mod["name"],
            "hours": int(mod["hours"]),
            "topics": [{"topic": clean(t["topic"]), "hours": int(t["hours"])} for t in mod["topics"]],
        })
    plans.append({
        "program": "Орлята России",
        "class": cls,
        "source": "Рабочая программа курса внеурочной деятельности Орлята России для 1-4 классов.doc",
        "groups": groups,
    })

# 3. «Функциональная грамотность» 1–4
fg14 = load("fg14.json")
for cls in ["1", "2", "3", "4"]:
    groups = []
    for mod in fg14[cls]:
        topics = [{"topic": clean(t["topic"], FG14_FIXES), "hours": int(t["hours"])} for t in mod["topics"]]
        groups.append({"name": mod["name"], "hours": sum(t["hours"] for t in topics), "topics": topics})
    plans.append({
        "program": "Функциональная грамотность",
        "class": cls,
        "source": "Рабочая программа курса внеурочной деятельности Функциональная грамотность 1-4 кл .doc",
        "groups": groups,
    })

# 4. «Функциональная грамотность» 5–9
fg59 = load("fg59.json")
for cls in ["5", "6", "7", "8", "9"]:
    groups = []
    for mod in sorted(fg59[cls], key=lambda g: (g["quarter"], g["order"])):
        topics = [{"topic": clean(t["topic"], FG59_FIXES), "hours": int(t["hours"])} for t in mod["topics"]]
        groups.append({
            "name": f"{mod['quarter']} четверть. {mod['name']}",
            "hours": sum(t["hours"] for t in topics),
            "topics": topics,
        })
    plans.append({
        "program": "Функциональная грамотность",
        "class": cls,
        "source": "Рабочая программа курса внеурочной деятельности Функциональная грамотность -5-9-классы.dot",
        "groups": groups,
    })

# 5. «Россия — мои горизонты» 6–9
ross = load("rossiya_6_9.json")
for cls in ["6", "7", "8", "9"]:
    plans.append({
        "program": "Россия — мои горизонты",
        "class": cls,
        "source": "РП Россия - мои горизонты.docx",
        "groups": [plain_group(None, ross)],
    })

# Sort plans by class then program order
program_order = {
    "Разговоры о важном": 0,
    "Орлята России": 1,
    "Функциональная грамотность": 2,
    "Россия — мои горизонты": 3,
}
plans.sort(key=lambda p: (int(p["class"]), program_order[p["program"]]))

for p in plans:
    p["total"] = sum(g["hours"] for g in p["groups"])
    p["topic_count"] = sum(len(g["topics"]) for g in p["groups"])

json.dump(plans, open(os.path.join(DATA, "plans.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)

print(f"Всего КТП: {len(plans)}")
for p in plans:
    print(f"{p['class']} класс | {p['program']:<27} | тем: {p['topic_count']:>2} | часов: {p['total']:>2} | модулей: {sum(1 for g in p['groups'] if g['name'])}")
