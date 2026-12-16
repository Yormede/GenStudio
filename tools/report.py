# GenStudio - rapport GPU : bande passante theorique + telemetrie par rendu.
# Usage : python report.py  -> ecrit C:\GenStudio\bench\RAPPORT_GPU.md
import csv, glob, json, os, sqlite3, statistics as st

ROOT = r"C:\GenStudio"
MODELS = r"C:\Users\Ahmi\AppData\Local\Comfy-Desktop\ComfyUI-Shared\models"

# --- RTX 3090 : specifications constructeur ---
BUS_BITS = 384
GDDR6X_GBPS = 19.5            # debit par broche (Gbit/s)
VRAM_BW = BUS_BITS * GDDR6X_GBPS / 8          # Go/s
def pcie_bw(gen, lanes):       # Go/s utiles par sens (encodage 128b/130b a partir de Gen3)
    gt = {1: 2.5, 2: 5.0, 3: 8.0, 4: 16.0, 5: 32.0}[gen]
    enc = 0.8 if gen <= 2 else 128 / 130
    return gt * lanes * enc / 8
FP16_TFLOPS, INT8_TOPS = 71.0, 284.0          # tenseurs, dense (Ampere GA102, 3090)

rows = []
for f in sorted(glob.glob(os.path.join(ROOT, "logs", "gpu_*.csv"))):
    with open(f, encoding="utf-8") as fh:
        rows += [r for r in csv.DictReader(fh)]
link = sorted({(int(r["pcie_link_gen_current"]), int(r["pcie_link_width_current"])) for r in rows if r.get("job_id")}, reverse=True)
gen, lanes = link[0] if link else (4, 2)
LINK_BW = pcie_bw(gen, lanes)

db = sqlite3.connect(os.path.join(ROOT, "data", "genstudio.db"))
db.row_factory = sqlite3.Row
jobs = {str(j["id"]): j for j in db.execute("SELECT id, app_id, status, params, started_at, finished_at FROM jobs")}

out = []
w = out.append
w("# Rapport GPU — RTX 3090 sur mini-PC\n")
w("## Bande passante théorique\n")
w("| Lien | Calcul | Débit |\n|---|---|---|")
w(f"| VRAM GDDR6X | {BUS_BITS} bits × {GDDR6X_GBPS} Gbit/s ÷ 8 | **{VRAM_BW:.0f} Go/s** |")
w(f"| PCIe mesuré sous charge : Gen{gen} x{lanes} | {gen and {1:2.5,2:5,3:8,4:16,5:32}[gen]} GT/s × {lanes} × 128/130 ÷ 8 | **{LINK_BW:.2f} Go/s** |")
w(f"| PCIe Gen4 x16 (slot complet, pour comparaison) | 16 × 16 × 128/130 ÷ 8 | {pcie_bw(4,16):.1f} Go/s |")
w(f"| PCIe Gen4 x4 (OCuLink / M.2 complet) | | {pcie_bw(4,4):.2f} Go/s |")
w(f"\nLe lien actuel ne donne que **{LINK_BW / pcie_bw(4,16) * 100:.0f} %** d'un slot x16. Conséquence : chaque modèle doit tenir "
  "entièrement en VRAM. Tout déchargement (offload) vers la RAM pendant le calcul passe par ce goulot.\n")
w("Calcul brut (tenseurs, dense) : " f"{FP16_TFLOPS:.0f} TFLOPS FP16 ; {INT8_TOPS:.0f} TOPS INT8. Les modèles installés sont en INT8 "
  "(`int8_convrot`) : sur Ampere, l'INT8 tourne nativement (pas de FP8 matériel avant Ada).\n")

w("## Temps minimum de transfert RAM → VRAM par modèle (lien actuel)\n")
w("| Modèle | Taille | Temps mini via le lien | Lecture une fois de la VRAM |\n|---|---|---|---|")
sizes = []
for p in glob.glob(os.path.join(MODELS, "**", "*.safetensors"), recursive=True):
    sizes.append((os.path.getsize(p) / 1e9, os.path.relpath(p, MODELS)))
for gb, name in sorted(sizes, reverse=True)[:14]:
    w(f"| `{name}` | {gb:.1f} Go | {gb / LINK_BW:.1f} s | {gb / VRAM_BW * 1000:.0f} ms |")
w("\nLecture depuis le SSD et désérialisation s'ajoutent : le premier rendu après un changement de modèle est plus long.\n")

w("## Rendus mesurés\n")
w("| Job | Mode | Réglages | Durée | T° max | T° moy | Util. moy | Conso max | Conso moy | VRAM max | Énergie |\n|---|---|---|---|---|---|---|---|---|---|---|")
by = {}
for r in rows:
    if r.get("job_id"): by.setdefault(r["job_id"], []).append(r)
for jid, g in sorted(by.items(), key=lambda x: int(x[0])):
    j = jobs.get(jid)
    if not j or j["status"] != "done": continue
    f = lambda k: [float(x[k]) for x in g if x[k] not in ("", "[N/A]")]
    t, u, p, m = f("temperature_gpu"), f("utilization_gpu"), f("power_draw"), f("memory_used")
    dur = (j["finished_at"] - j["started_at"]) / 1000 if j["finished_at"] else 0
    prm = json.loads(j["params"])
    keys = [str(prm[k]) for k in ("quality", "accel", "duration", "size", "detail", "aspect") if k in prm]
    wh = st.mean(p) * dur / 3600 if p else 0
    w(f"| {jid} | {j['app_id']} | {' · '.join(keys)} | {dur:.0f} s | {max(t):.0f} °C | {st.mean(t):.0f} °C | {st.mean(u):.0f} % | "
      f"{max(p):.0f} W | {st.mean(p):.0f} W | {max(m) / 1024:.1f} Go | {wh:.1f} Wh |")
w("\nTélémétrie brute : `C:\\GenStudio\\logs\\gpu_*.csv` (toutes les 2 s pendant un rendu).")
open(os.path.join(ROOT, "bench", "RAPPORT_GPU.md"), "w", encoding="utf-8").write("\n".join(out))
print("\n".join(out))
