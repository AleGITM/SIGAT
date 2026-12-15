"""Verifica la entrada de psql sin conectarse a PostgreSQL."""
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import migrar


class MigratorEncodingTest(unittest.TestCase):
    def test_utf8_independiente_del_entorno(self):
        script = migrar.build_script(migrar.load_migrations())
        self.assertFalse(script.isascii())
        with patch.dict(os.environ, PGCLIENTENCODING="WIN1252", PGHOST="localhost"), \
                patch.object(sys, "argv", ["migrar.py", "sigat"]), \
                patch.object(migrar.subprocess, "run") as run:
            run.return_value.returncode = 3
            self.assertEqual(migrar.main(), 3)
            self.assertEqual(os.environ["PGCLIENTENCODING"], "WIN1252")
        run.assert_called_once()
        args, options = run.call_args
        self.assertEqual(args[0], ["psql", "-X", "-w", "--dbname", "sigat", "--file", "-"])
        self.assertEqual(options["input"], script.encode("utf-8"))
        self.assertEqual(options["env"]["PGCLIENTENCODING"], "UTF8")
        self.assertEqual(options["env"]["PGHOST"], "localhost")


if __name__ == "__main__":
    unittest.main()
