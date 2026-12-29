"""python -m eval.test_soustitres : le decalage par les repliques, sans reseau."""
from soustitres import decalages, deduis, repliques


def srt(L):
    h = lambda t: f"{int(t // 3600):02}:{int(t % 3600 // 60):02}:{t % 60:06.3f}"
    return "WEBVTT\n\n" + "\n\n".join(f"{h(t)} --> {h(t + 2)}\n{x}" for t, x in L)


def ass(L):
    h = lambda t: f"{int(t // 3600)}:{int(t % 3600 // 60):02}:{t % 60:05.2f}"
    return "\n".join(f"Dialogue: 0,{h(t)},{h(t + 2)},Main,,0,0,0,,{{\\i1}}{x}" for t, x in L)


MP = [(float(t), f"Replique numero {t}") for t in [*range(10, 100, 10), *range(200, 1300, 10)]]
OP, ED = {"start": 105.0, "end": 195.0}, {"start": 1300.0, "end": 1390.0}


def P(f):
    return decalages([{"l": "en", "b": ass([(t + f(t), x) for t, x in MP])}], [{"l": "en", "b": srt(MP)}])


def main():
    assert repliques(srt(MP))[0] == (10.0, "repliquenumero10") and len(repliques(ass(MP))) == len(MP)
    x, cas = deduis("op", OP, 1400, P(lambda t: -16.5))
    assert cas == "deux cotes" and abs(x["start"] - 88.5) < .02 and abs(x["end"] - 178.5) < .02
    # L'exemple de Luc : 1 s de moins avant le generique, 2 s de plus apres. On s'abstient.
    assert deduis("op", OP, 1400, P(lambda t: -1 if t < 150 else 2)) == (None, "montage different")
    assert deduis("op", OP, 1400, P(lambda t: 0 if t < 150 else .3))[0] is None
    # Repliques qui se contredisent, ou trop peu : on s'abstient.
    assert deduis("op", OP, 1400, P(lambda t: (t // 10) % 5))[0] is None
    assert deduis("op", OP, 1400, [(90.0, 0.0), (200.0, 0.0)])[0] is None
    assert deduis("ed", ED, 1400, P(lambda t: 3.0))[1] == "ed final"
    assert deduis("ed", ED, 1700, P(lambda t: 3.0))[0] is None, "ED sans replique apres lui, loin de la fin"
    # Une autre langue, ou une replique repetee, ne compte pas.
    assert not decalages([{"l": "fr", "b": ass(MP)}], [{"l": "en", "b": srt(MP)}])
    assert not decalages([{"l": "en", "b": ass(MP + MP)}], [{"l": "en", "b": srt(MP)}])
    print("test_soustitres : OK")


if __name__ == "__main__":
    main()
