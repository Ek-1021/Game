"""Where the model scripts work. Nothing in it is committed: see README.md."""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Blend files in sol/, game files in snm/, textures in tex/mon/, MakeHuman's assets in mh/data/.
WORK = os.environ.get('MODELS_WORK', os.path.join(ROOT, '.models'))
# The mpfb package folder of a clone of github.com/makehumancommunity/mpfb2 (src/mpfb).
MPFB = os.environ.get('MPFB', os.path.join(WORK, 'mpfb2', 'src', 'mpfb'))
for d in ('sol', 'snm', 'tex/mon', 'mh/data'):
    os.makedirs(os.path.join(WORK, d), exist_ok=True)
