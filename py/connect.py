"""Runs NetFolio's mail readers inside the visitor's browser tab (Pyodide, in a Web Worker).

The readers are the same files NetFolio runs on a Mac: contract_notes.py, mutual_funds.py and us_stocks.py
(copied here from github.com/udaysrinu/NetFolio) on top of inboxkit. Nothing in them is rewritten. This file
only swaps the four things a browser does differently:

  Gmail      inboxkit's GmailDocuments gets a service that calls Gmail's REST API with the visitor's own token.
             The mail goes from Google to this tab and nowhere else.
  PDFs       pdfplumber opens a locked PDF itself (the Mac uses pikepdf, which has no browser build).
  the PAN    held in memory for this run; never stored.
  prices     NAVs and US quotes come from this site's own /api, which is sent only ISINs, a company name or tickers.

The readers keep their checks: a mail counts only if Gmail's DKIM and DMARC verdict says it came from the sender,
a PDF only if it is password-locked, a contract note or statement only if its own sums add up.
"""
import io, json, os, sys
from urllib.parse import urlencode, quote

import js                                           # the worker's globals: syncGet, progress, stage, ORIGIN
import inboxkit.inbox as _inbox
import inboxkit.pdf as _pdf
import inboxkit.secrets as _secrets
import inboxkit.passwords as _pw

# Bump when a reader's answer for the SAME mail changes (a parser fix). What a browser stored under an older number
# is then read again from the mail, because a mail already stored is otherwise never opened twice.
VERSION = 2
API = str(js.GMAIL)                                # Gmail's REST API (a local stand-in under test, see the worker)
STATE = {'token': '', 'pan': '', 'custom': [], 'mails': 0}


class SignInExpired(Exception):
    pass


def _get(url, auth=True):
    r = js.syncGet(url, STATE['token'] if auth else '')
    if auth and r.status == 401:
        raise SignInExpired('the Google sign-in expired')
    if r.status != 200:
        raise RuntimeError(f'HTTP {r.status} from {url.split("?")[0]}')
    return json.loads(r.text)


# --- Gmail: the three calls inboxkit makes, as plain GETs -------------------------------------------------
class _Call:
    def __init__(self, url):
        self.url = url

    def execute(self, num_retries=0):
        return _get(self.url)


class _Attachments:
    def get(self, userId, messageId, id):
        return _Call(f'{API}messages/{quote(messageId)}/attachments/{quote(id)}')


class _Messages:
    def list(self, userId, q, maxResults=100, pageToken=None):
        p = {'q': q, 'maxResults': maxResults}
        if pageToken:
            p['pageToken'] = pageToken
        return _Call(API + 'messages?' + urlencode(p))

    def get(self, userId, id, format='full'):
        STATE['mails'] += 1
        js.progress(STATE['mails'])
        return _Call(f'{API}messages/{quote(id)}?format={format}')

    def attachments(self):
        return _Attachments()


class _Service:
    def users(self):
        return self

    def messages(self):
        return _Messages()


class _BrowserGmail(_inbox.GmailDocuments):
    def __init__(self, query, **kw):
        super().__init__(query, app='sharecase', service=_Service())


class _Memory:
    """Stands in for the OS keychain: the only secret a reader asks for is the PAN."""
    def __init__(self, *a, **k):
        pass

    def get(self, key):
        return STATE['pan'] if key == 'pan' else None


# --- PDFs: pdfplumber opens them with the password, no separate decrypt step --------------------------------
class _Opened(bytes):
    text = ''


def _read(data, pw):
    import pdfplumber
    with pdfplumber.open(io.BytesIO(bytes(data)), password=pw) as p:
        return '\n'.join(pg.extract_text() or '' for pg in p.pages)


def _wrong_password(e):
    """Did the PDF library refuse the password (and not, say, choke on a broken file)? It wraps its own errors, so
    the answer is in what it wrapped."""
    return any(type(x).__name__ == 'PDFPasswordIncorrect' for x in (e, e.__context__, e.__cause__, *e.args) if x is not None)


def _locked(data):
    """A genuine statement is always password-protected; one that opens with no password did not come from the sender.
    A file too broken to open is passed on as locked: reading it is where that gets reported."""
    import pdfplumber
    try:
        with pdfplumber.open(io.BytesIO(bytes(data)), password='') as p:
            len(p.pages)
        return False
    except Exception:
        return True


def _decrypt(self, data, hints):
    for pw in [''] + list(STATE['custom']) + _pw.candidates(hints):
        try:
            out = _Opened(data)
            out.text = _read(data, pw)
            return out
        except Exception as e:
            if not _wrong_password(e):            # a broken PDF: no password will help, so do not ask for one
                what = type(e.args[0]).__name__ if e.args and isinstance(e.args[0], Exception) else type(e).__name__
                raise _pdf.PdfDecryptError(f'this PDF could not be read ({what})') from e
    raise _pdf.PdfDecryptError('NEEDS_PASSWORD: none of the passwords tried opens this PDF')


def _extract(self, data):
    return data.text if isinstance(data, _Opened) else _read(data, '')


_inbox.GmailDocuments = _BrowserGmail
_secrets.SecretStore = _Memory
_pdf.PdfDecryptor.decrypt = _decrypt
_pdf.PdfTextExtractor.extract = _extract

import contract_notes as cn                          # after the swaps: the readers import inboxkit lazily
import mutual_funds as mf
import us_stocks as us

cn.locked = _locked


def _navs(isins):
    return {k: tuple(v) for k, v in _get(f'{js.ORIGIN}/api/nav?isins={",".join(sorted(isins))}', auth=False)['navs'].items()}


def _ticker(name, overrides):
    return overrides.get(name) or _get(f'{js.ORIGIN}/api/price?find={quote(name)}', auth=False).get('symbol')


def _last(sym):
    if sym == 'INR=X':                                # the dollar's rupee rate rides on every US quote
        r = _get(f'{js.ORIGIN}/api/price?us=AAPL', auth=False)
        return r['fx'], r['fx_prev']
    r = _get(f'{js.ORIGIN}/api/price?us={quote(sym)}', auth=False)
    return r['prices'].get(sym), r['prev'].get(sym)


mf.navs, us.ticker, us.last = _navs, _ticker, _last

HERE = os.path.dirname(os.path.abspath(cn.__file__))
FILES = ('_contract_notes.json', '_contract_notes_refused.json', '_mutual_funds.json', '_us_stocks.json')
FIRST_YEAR = 2010                                     # the broker's first year: no contract note is older


def _contract_notes():
    """Every contract note. The first time, a year at a time, oldest first, each year saved before the next is asked
    for: a sign-in that runs out part-way (it lasts an hour) keeps the years already read. After that the reader's
    own rule applies: only what is newer than the last note it has."""
    store = os.path.join(HERE, '_contract_notes.json')
    if os.path.exists(store) and json.load(open(store)):
        return cn.fetch()
    import datetime
    for y in range(FIRST_YEAR, datetime.date.today().year + 1):
        cn.fetch(since=f'{y}-01-01', until=f'{y + 1}-01-03')        # two days past the year's end: Gmail cuts days in its own time zone


SOURCES = (('contract notes', _contract_notes), ('mutual funds', mf.main), ('US stocks', us.main))


def run(state_json):
    """One pass over the mailbox. `files` in is what the last pass stored, so only new mail is downloaded; `files` out
    replaces it. A source that fails says why and the others still run. When Google stops accepting the sign-in the
    pass ends there and returns what it has (`expired`), so nothing already read is lost."""
    s = json.loads(state_json)
    if s.get('v') != VERSION:
        s['files'] = {}
    STATE.update(token=s['token'], pan=s.get('pan', ''), custom=list(s.get('custom', [])), mails=0)
    for name in FILES:
        path = os.path.join(HERE, name)
        if name in s.get('files', {}):
            open(path, 'w').write(s['files'][name])
        elif os.path.exists(path):
            os.remove(path)
    # a PDF refused only because no password opened it is retried once a password has been supplied
    rp = os.path.join(HERE, '_contract_notes_refused.json')
    if STATE['custom'] and os.path.exists(rp):
        kept = {k: v for k, v in json.load(open(rp)).items() if 'NEEDS_PASSWORD' not in v.get('why', '')}
        json.dump(kept, open(rp, 'w'))
    mp = os.path.join(HERE, '_mutual_funds.json')
    if STATE['custom'] and os.path.exists(mp):       # the statement reader remembers every mail it has looked at: look again
        m = json.load(open(mp)); m.pop('seen', None); json.dump(m, open(mp, 'w'))
    errors, said, expired = {}, {}, False
    for label, fn in SOURCES:
        if expired:
            break
        js.stage(label)
        buf, old = io.StringIO(), sys.stdout
        sys.stdout = buf
        try:
            fn()
        except SignInExpired:
            expired = True
        except SystemExit as e:
            errors[label] = str(e) if e.code not in (0, None) else ''
        except Exception as e:
            errors[label] = f'{type(e).__name__}: {e}'
        finally:
            sys.stdout = old
        said[label] = buf.getvalue().strip()
    files = {n: open(os.path.join(HERE, n)).read() for n in FILES if os.path.exists(os.path.join(HERE, n))}
    need = 'NEEDS_PASSWORD' in files.get('_contract_notes_refused.json', '') or any('NEEDS_PASSWORD' in v for v in said.values())
    return json.dumps({'files': files, 'errors': {k: v for k, v in errors.items() if v}, 'said': said, 'needs_password': need,
                       'mails': STATE['mails'], 'v': VERSION, 'expired': expired})
