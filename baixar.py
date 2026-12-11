import argparse
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE / "core"))

from catalog import download_all


def main():
    parser = argparse.ArgumentParser(description="Baixa temas e plugins do catalogo oficial do BetterDiscord sem ativar nada.")
    parser.add_argument("--temas", action="store_true", help="baixar so temas")
    parser.add_argument("--plugins", action="store_true", help="baixar so plugins")
    parser.add_argument("--limite", type=int, default=0, help="maximo de itens")
    options = parser.parse_args()
    kinds = {"theme", "plugin"}
    if options.temas and not options.plugins:
        kinds = {"theme"}
    elif options.plugins and not options.temas:
        kinds = {"plugin"}

    def report(status, entry, detail):
        print("[%s] %s %s" % (status, entry["type"], entry.get("name", "")))
        if status == "erro":
            print("      " + str(detail))

    directories = {"theme": BASE / "themes", "plugin": BASE / "plugins"}
    counts = download_all(kinds, directories, options.limite, report)
    print("Resumo: " + ", ".join("%s=%d" % item for item in counts.items()))
    print("Nada foi ativado. Ative pelo painel (Ctrl+Shift+T).")


if __name__ == "__main__":
    main()
