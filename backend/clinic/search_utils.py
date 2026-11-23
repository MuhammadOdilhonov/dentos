import re
from django.db.models import Q

CYR_TO_LAT_MAP = [
    ('ш', 'sh'), ('ч', 'ch'), ('ғ', 'g\''), ('ў', 'o\''), ('ё', 'yo'),
    ('ю', 'yu'), ('я', 'ya'), ('ц', 'ts'), ('а', 'a'), ('б', 'b'),
    ('в', 'v'), ('г', 'g'), ('д', 'd'), ('е', 'e'), ('ж', 'j'),
    ('з', 'z'), ('и', 'i'), ('й', 'y'), ('к', 'k'), ('л', 'l'),
    ('м', 'm'), ('н', 'n'), ('о', 'o'), ('п', 'p'), ('р', 'r'),
    ('с', 's'), ('т', 't'), ('у', 'u'), ('ф', 'f'), ('х', 'x'),
    ('ҳ', 'h'), ('қ', 'q'), ('э', 'e'), ('ъ', ''), ('ь', '')
]

LAT_TO_CYR_MAP = [
    ('sh', 'ш'), ('ch', 'ч'),
    ('g\'', 'ғ'), ('g’', 'ғ'), ('gʻ', 'ғ'), ('g`', 'ғ'),
    ('o\'', 'ў'), ('o’', 'ў'), ('oʻ', 'ў'), ('o`', 'ў'),
    ('yo', 'ё'), ('yu', 'ю'), ('ya', 'я'), ('ts', 'ц'),
    ('a', 'а'), ('b', 'б'), ('v', 'в'), ('g', 'г'), ('d', 'д'),
    ('e', 'е'), ('j', 'ж'), ('z', 'з'), ('i', 'и'), ('y', 'й'),
    ('k', 'к'), ('l', 'л'), ('m', 'м'), ('n', 'н'), ('o', 'о'),
    ('p', 'п'), ('r', 'р'), ('s', 'с'), ('t', 'т'), ('u', 'у'),
    ('f', 'ф'), ('x', 'х'), ('h', 'ҳ'), ('q', 'қ')
]

def cyr_to_lat(s: str) -> str:
    res = (s or '').lower()
    for c, l in CYR_TO_LAT_MAP:
        res = res.replace(c, l)
    return res

def lat_to_cyr(s: str) -> str:
    res = (s or '').lower()
    for l, c in LAT_TO_CYR_MAP:
        res = res.replace(l, c)
    return res

def build_patient_token_q(token: str) -> Q:
    t_clean = token.strip().lower()
    if not t_clean:
        return Q()

    t_lat = cyr_to_lat(t_clean)
    t_cyr = lat_to_cyr(t_clean)
    t_digits = re.sub(r'\D', '', t_clean)

    # SQLite LIKE is case-sensitive for non-ASCII (Cyrillic), so include capitalized and uppercase variants
    q = (
        Q(full_name__icontains=t_clean) |
        Q(full_name__icontains=t_clean.capitalize()) |
        Q(full_name__icontains=t_clean.upper()) |
        Q(full_name__icontains=t_lat) |
        Q(full_name__icontains=t_lat.capitalize()) |
        Q(full_name__icontains=t_lat.upper()) |
        Q(full_name__icontains=t_cyr) |
        Q(full_name__icontains=t_cyr.capitalize()) |
        Q(full_name__icontains=t_cyr.upper()) |
        Q(phone__icontains=t_clean) |
        Q(id__iexact=t_clean)
    )
    if t_digits and len(t_digits) >= 2:
        q |= Q(phone__icontains=t_digits)

    return q

def build_appointment_token_q(token: str) -> Q:
    t_clean = token.strip().lower()
    if not t_clean:
        return Q()

    t_lat = cyr_to_lat(t_clean)
    t_cyr = lat_to_cyr(t_clean)
    t_digits = re.sub(r'\D', '', t_clean)

    q = (
        Q(patient__full_name__icontains=t_clean) |
        Q(patient__full_name__icontains=t_clean.capitalize()) |
        Q(patient__full_name__icontains=t_clean.upper()) |
        Q(patient__full_name__icontains=t_lat) |
        Q(patient__full_name__icontains=t_lat.capitalize()) |
        Q(patient__full_name__icontains=t_lat.upper()) |
        Q(patient__full_name__icontains=t_cyr) |
        Q(patient__full_name__icontains=t_cyr.capitalize()) |
        Q(patient__full_name__icontains=t_cyr.upper()) |
        Q(patient__phone__icontains=t_clean) |
        Q(treatment_notes__icontains=t_clean)
    )
    if t_digits and len(t_digits) >= 2:
        q |= Q(patient__phone__icontains=t_digits)

    return q
