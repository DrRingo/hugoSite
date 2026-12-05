/*!
 * bb-form-alpine.js — Headless Alpine.js Web Engine cho logos-forge bb-form
 * Hỗ trợ:
 *   1. Pure JS EDN Subset Reader/Writer (BbEdn.parse / BbEdn.stringify)
 *   2. Exact core/eval-expr Expression Evaluator & {{expr}} Interpolation (BbExpr)
 *   3. Alpine.data('bbForm', cfg) cho cả 2 chế độ:
 *        - run='local'  (chạy EDN trong trình duyệt, view='all'|'step')
 *        - run='server' (giao tiếp bbform-wire/v1 với server, view='step'|'all')
 *   4. Decoupled CSS classes (.org-bbform* / .bf-*) dùng token --org-*.
 */
(function (root) {
  "use strict";

  /* =========================================================================
     1. EDN TYPES & PURE JS PARSER / SERIALIZER (BbEdn)
     ========================================================================= */

  function BbKeyword(name, ns) {
    this.ns = ns || null;
    this.name = String(name);
    this.fqn = this.ns ? this.ns + "/" + this.name : this.name;
  }
  BbKeyword.prototype.toString = function () {
    return ":" + this.fqn;
  };
  BbKeyword.prototype.valueOf = function () {
    return this.fqn;
  };

  var _kwCache = Object.create(null);
  function kw(nameOrFqn, maybeNs) {
    var fqn = maybeNs ? maybeNs + "/" + nameOrFqn : String(nameOrFqn);
    if (fqn.charAt(0) === ":") fqn = fqn.slice(1);
    if (_kwCache[fqn]) return _kwCache[fqn];
    var slash = fqn.indexOf("/");
    var inst = slash > 0
      ? new BbKeyword(fqn.slice(slash + 1), fqn.slice(0, slash))
      : new BbKeyword(fqn, null);
    _kwCache[fqn] = inst;
    return inst;
  }

  function isKw(x) {
    return x instanceof BbKeyword;
  }

  var NOT_ANSWERED = kw("not-answered");
  function isNotAnswered(x) {
    return isKw(x) && x.fqn === "not-answered";
  }

  function BbSymbol(name, ns) {
    this.ns = ns || null;
    this.name = String(name);
    this.fqn = this.ns ? this.ns + "/" + this.name : this.name;
  }
  BbSymbol.prototype.toString = function () {
    return this.fqn;
  };

  function BbSet(items) {
    this.items = [];
    var arr = Array.isArray(items) ? items : [];
    for (var i = 0; i < arr.length; i++) {
      if (!this.has(arr[i])) this.items.push(arr[i]);
    }
  }
  BbSet.prototype.has = function (val) {
    for (var i = 0; i < this.items.length; i++) {
      if (ednEq(this.items[i], val)) return true;
    }
    return false;
  };

  function tagColl(arr, kind) {
    try {
      Object.defineProperty(arr, "__ednType", { value: kind, enumerable: false });
    } catch (_) {}
    return arr;
  }

  function isPlainMap(x) {
    return (
      x !== null &&
      typeof x === "object" &&
      !Array.isArray(x) &&
      !(x instanceof BbKeyword) &&
      !(x instanceof BbSymbol) &&
      !(x instanceof BbSet) &&
      !(x instanceof Date)
    );
  }

  function ednEq(a, b) {
    if (a === b) return true;
    if (a === null || a === undefined || b === null || b === undefined) {
      return a === b;
    }
    if (isKw(a) || isKw(b)) {
      return isKw(a) && isKw(b) && a.fqn === b.fqn;
    }
    if (a instanceof BbSymbol || b instanceof BbSymbol) {
      return a instanceof BbSymbol && b instanceof BbSymbol && a.fqn === b.fqn;
    }
    if (a instanceof BbSet || b instanceof BbSet) {
      if (!(a instanceof BbSet && b instanceof BbSet)) return false;
      if (a.items.length !== b.items.length) return false;
      return a.items.every(function (item) {
        return b.has(item);
      });
    }
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        if (!ednEq(a[i], b[i])) return false;
      }
      return true;
    }
    if (isPlainMap(a) && isPlainMap(b)) {
      var ka = Object.keys(a);
      var kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (var j = 0; j < ka.length; j++) {
        var key = ka[j];
        if (!Object.prototype.hasOwnProperty.call(b, key) || !ednEq(a[key], b[key])) {
          return false;
        }
      }
      return true;
    }
    return false;
  }

  function ednStrVal(x) {
    if (x === null || x === undefined) return "";
    if (isKw(x)) return x.name;
    if (x instanceof BbSymbol) return x.name;
    return String(x);
  }

  function ednKeyProp(k) {
    if (isKw(k)) return { prop: k.fqn, isStr: false };
    if (k instanceof BbSymbol) return { prop: k.fqn, isStr: false };
    if (typeof k === "string") return { prop: k, isStr: true };
    return { prop: String(k), isStr: true };
  }

  function parseEdn(input) {
    var src = String(input || "");
    var len = src.length;
    var pos = 0;

    function isWs(ch) {
      return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === ",";
    }

    function isDelim(ch) {
      return (
        !ch ||
        isWs(ch) ||
        ch === '"' ||
        ch === ";" ||
        ch === "[" ||
        ch === "]" ||
        ch === "{" ||
        ch === "}" ||
        ch === "(" ||
        ch === ")"
      );
    }

    function skipIgnored() {
      while (pos < len) {
        var ch = src.charAt(pos);
        if (isWs(ch)) {
          pos++;
        } else if (ch === ";") {
          while (pos < len && src.charAt(pos) !== "\n") pos++;
        } else if (ch === "#" && src.charAt(pos + 1) === "_") {
          pos += 2;
          readForm(); // discard next form
        } else {
          break;
        }
      }
    }

    function readString() {
      pos++; // skip opening "
      var out = "";
      while (pos < len) {
        var ch = src.charAt(pos++);
        if (ch === '"') return out;
        if (ch === "\\") {
          if (pos >= len) throw new SyntaxError("EDN: Chuỗi kết thúc đột ngột sau dấu \\");
          var esc = src.charAt(pos++);
          switch (esc) {
            case "n": out += "\n"; break;
            case "r": out += "\r"; break;
            case "t": out += "\t"; break;
            case "b": out += "\b"; break;
            case "f": out += "\f"; break;
            case '"': out += '"'; break;
            case "\\": out += "\\"; break;
            case "u":
              var hex = src.slice(pos, pos + 4);
              if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new SyntaxError("EDN: Escape \\u không hợp lệ");
              out += String.fromCharCode(parseInt(hex, 16));
              pos += 4;
              break;
            default:
              out += esc;
          }
        } else {
          out += ch;
        }
      }
      throw new SyntaxError("EDN: Thiếu dấu đóng chuỗi \"");
    }

    function readToken() {
      var start = pos;
      while (pos < len && !isDelim(src.charAt(pos))) {
        pos++;
      }
      return src.slice(start, pos);
    }

    function readCollection(closeCh, kind) {
      pos++; // skip opener
      var items = [];
      while (true) {
        skipIgnored();
        if (pos >= len) throw new SyntaxError("EDN: Thiếu dấu đóng '" + closeCh + "'");
        if (src.charAt(pos) === closeCh) {
          pos++;
          return tagColl(items, kind);
        }
        items.push(readForm());
      }
    }

    function readMap() {
      pos++; // skip {
      var obj = {};
      var strKeys = new Set();
      while (true) {
        skipIgnored();
        if (pos >= len) throw new SyntaxError("EDN: Thiếu dấu đóng '}'");
        if (src.charAt(pos) === "}") {
          pos++;
          if (strKeys.size > 0) {
            try {
              Object.defineProperty(obj, "__ednStrKeys", { value: strKeys, enumerable: false });
            } catch (_) {}
          }
          return obj;
        }
        var k = readForm();
        skipIgnored();
        if (pos >= len || src.charAt(pos) === "}") {
          throw new SyntaxError("EDN: Map có số lượng phần tử lẻ");
        }
        var v = readForm();
        var info = ednKeyProp(k);
        obj[info.prop] = v;
        if (info.isStr) strKeys.add(info.prop);
      }
    }

    function readDispatch() {
      pos++; // skip #
      if (pos >= len) throw new SyntaxError("EDN: Kết thúc sau '#'");
      var next = src.charAt(pos);
      if (next === "{") {
        var items = readCollection("}", "set");
        return new BbSet(items);
      }
      if (next === "_") {
        pos++;
        readForm();
        return undefined;
      }
      if (next === '"') {
        return readString(); // regex literal #"..." -> pattern string
      }
      var tag = readToken();
      skipIgnored();
      return readForm(); // tagged literal -> unwrapped inner value
    }

    function parseAtom(tok) {
      if (tok === "nil") return null;
      if (tok === "true") return true;
      if (tok === "false") return false;
      if (tok.charAt(0) === ":") {
        var body = tok.charAt(1) === ":" ? tok.slice(2) : tok.slice(1);
        return kw(body);
      }
      if (/^[+-]?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/.test(tok)) {
        var n = Number(tok);
        if (!Number.isNaN(n)) return n;
      }
      return new BbSymbol(tok.indexOf("/") > 0 ? tok.slice(tok.indexOf("/") + 1) : tok,
                          tok.indexOf("/") > 0 ? tok.slice(0, tok.indexOf("/")) : null);
    }

    function readForm() {
      skipIgnored();
      if (pos >= len) return undefined;
      var ch = src.charAt(pos);
      if (ch === '"') return readString();
      if (ch === "[") return readCollection("]", "vector");
      if (ch === "(") return readCollection(")", "list");
      if (ch === "{") return readMap();
      if (ch === "#") return readDispatch();
      if (ch === "]" || ch === "}" || ch === ")") {
        throw new SyntaxError("EDN: Dấu đóng thừa '" + ch + "' tại vị trí " + pos);
      }
      if (ch === "'") {
        pos++;
        return readForm();
      }
      var tok = readToken();
      if (!tok) throw new SyntaxError("EDN: Token rỗng tại vị trí " + pos);
      return parseAtom(tok);
    }

    var parsed = readForm();
    return parsed === undefined ? null : parsed;
  }

  function escapeEdnStr(s) {
    return (
      '"' +
      String(s)
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\n/g, "\\n")
        .replace(/\r/g, "\\r")
        .replace(/\t/g, "\\t") +
      '"'
    );
  }

  function stringifyEdn(val) {
    if (val === null || val === undefined) return "nil";
    if (typeof val === "boolean") return val ? "true" : "false";
    if (typeof val === "number") return Number.isFinite(val) ? String(val) : "nil";
    if (typeof val === "string") return escapeEdnStr(val);
    if (isKw(val)) return ":" + val.fqn;
    if (val instanceof BbSymbol) return val.fqn;
    if (val instanceof BbSet) {
      return "#{" + val.items.map(stringifyEdn).join(" ") + "}";
    }
    if (Array.isArray(val)) {
      var kind = val.__ednType;
      var body = val.map(stringifyEdn).join(" ");
      return kind === "list" ? "(" + body + ")" : "[" + body + "]";
    }
    if (isPlainMap(val)) {
      var strKeys = val.__ednStrKeys instanceof Set ? val.__ednStrKeys : null;
      var pairs = [];
      var keys = Object.keys(val);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = val[k];
        if (v === undefined) continue;
        var kStr = strKeys && strKeys.has(k) ? escapeEdnStr(k) : ":" + k.replace(/^:/, "");
        pairs.push(kStr + " " + stringifyEdn(v));
      }
      return "{" + pairs.join(" ") + "}";
    }
    return escapeEdnStr(String(val));
  }

  var BbEdn = {
    BbKeyword: BbKeyword,
    BbSymbol: BbSymbol,
    BbSet: BbSet,
    kw: kw,
    isKw: isKw,
    eq: ednEq,
    strVal: ednStrVal,
    NOT_ANSWERED: NOT_ANSWERED,
    isNotAnswered: isNotAnswered,
    parse: parseEdn,
    stringify: stringifyEdn
  };

  /* =========================================================================
     2. EXPRESSION EVALUATOR & INTERPOLATION (Exact parity with core/eval-expr)
     ========================================================================= */

  function hasKey(obj, key) {
    return isPlainMap(obj) && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function getFromMap(obj, keyName) {
    if (!isPlainMap(obj)) return undefined;
    if (hasKey(obj, keyName)) return obj[keyName];
    return undefined;
  }

  function resolveVarValue(varKey, context) {
    var k = isKw(varKey) ? varKey.fqn : String(varKey).replace(/^:/, "");
    var ctx = context || {};
    var sources = [ctx.HiddenVar, ctx.selectedByUser, ctx, ctx.prefilled];
    for (var i = 0; i < sources.length; i++) {
      var src = sources[i];
      if (hasKey(src, k)) {
        var val = src[k];
        return val !== null && val !== undefined ? val : NOT_ANSWERED;
      }
    }
    return NOT_ANSWERED;
  }

  function coerceNum(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    if (typeof v === "string") {
      var t = v.trim();
      if (!t) return 0;
      var n = Number(t);
      return Number.isFinite(n) ? n : 0;
    }
    return 0;
  }

  function parseDateLike(v) {
    if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    if (typeof v !== "string") return null;
    var s = v.trim();
    var m;
    // YYYY-MM-DD or YYYY/MM/DD
    if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/))) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    // DD-MM-YYYY or DD/MM/YYYY
    if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/))) {
      return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    }
    var d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function isInvalidNumArg(v) {
    return isNotAnswered(v) || isKw(v) || v === null || v === undefined;
  }

  function evalExpr(expr, context) {
    var ctx = context || {};
    if (isKw(expr)) {
      var k = expr.fqn;
      if (
        hasKey(ctx.selectedByUser, k) ||
        hasKey(ctx.HiddenVar, k) ||
        hasKey(ctx, k) ||
        hasKey(ctx.prefilled, k)
      ) {
        return resolveVarValue(expr, ctx);
      }
      if (ctx.solver || (ctx.allVars instanceof Set && ctx.allVars.has(k))) {
        return NOT_ANSWERED;
      }
      return expr;
    }

    if (!Array.isArray(expr)) return expr;
    if (expr.length === 0) return expr;

    var head = expr[0];
    if (!isKw(head)) {
      return expr.map(function (item) {
        return evalExpr(item, ctx);
      });
    }

    var op = head.fqn;
    var args = expr.slice(1);

    switch (op) {
      case "var":
        return resolveVarValue(args[0], ctx);

      case "get": {
        var obj = evalExpr(args[0], ctx);
        var prop = evalExpr(args[1], ctx);
        var propKey = isKw(prop) ? prop.fqn : String(prop);
        return isPlainMap(obj) && hasKey(obj, propKey) ? obj[propKey] : null;
      }

      case "and": {
        var evaluated = args.map(function (a) { return evalExpr(a, ctx); });
        if (evaluated.some(function (v) { return v === false; })) return false;
        if (evaluated.some(isNotAnswered)) return ctx.solver ? NOT_ANSWERED : false;
        return true;
      }

      case "or": {
        var evOr = args.map(function (a) { return evalExpr(a, ctx); });
        if (evOr.some(function (v) { return v !== null && v !== undefined && v !== false && !isNotAnswered(v); })) {
          return true;
        }
        if (evOr.some(isNotAnswered)) return ctx.solver ? NOT_ANSWERED : false;
        return false;
      }

      case "not": {
        var nv = evalExpr(args[0], ctx);
        return isNotAnswered(nv) ? NOT_ANSWERED : !nv;
      }

      case "=":
      case "==": {
        var fArg = args[0];
        var fVal = isKw(fArg) ? resolveVarValue(fArg, ctx) : evalExpr(fArg, ctx);
        var restVals = args.slice(1).map(function (a) { return evalExpr(a, ctx); });
        var allEq = [fVal].concat(restVals);
        if (allEq.some(isNotAnswered)) return NOT_ANSWERED;
        for (var ei = 1; ei < allEq.length; ei++) {
          if (!ednEq(allEq[0], allEq[ei])) return false;
        }
        return true;
      }

      case "!=":
      case "not=": {
        var nfArg = args[0];
        var nfVal = isKw(nfArg) ? resolveVarValue(nfArg, ctx) : evalExpr(nfArg, ctx);
        var nfRest = args.slice(1).map(function (a) { return evalExpr(a, ctx); });
        var allNe = [nfVal].concat(nfRest);
        if (allNe.some(isNotAnswered)) return NOT_ANSWERED;
        if (allNe.length === 2) return !ednEq(allNe[0], allNe[1]);
        for (var ni = 0; ni < allNe.length; ni++) {
          for (var nj = ni + 1; nj < allNe.length; nj++) {
            if (ednEq(allNe[ni], allNe[nj])) return true; // Clojure not= is not(apply = ...)
          }
        }
        return allNe.length <= 1 ? false : !allNe.every(function (v) { return ednEq(v, allNe[0]); });
      }

      case ">":
      case "<":
      case ">=":
      case "<=": {
        var cmpArgs = args.map(function (a) { return evalExpr(a, ctx); });
        if (cmpArgs.some(isInvalidNumArg)) return NOT_ANSWERED;
        var nums = cmpArgs.map(coerceNum);
        for (var ci = 0; ci < nums.length - 1; ci++) {
          var aNum = nums[ci], bNum = nums[ci + 1];
          if (op === ">" && !(aNum > bNum)) return false;
          if (op === "<" && !(aNum < bNum)) return false;
          if (op === ">=" && !(aNum >= bNum)) return false;
          if (op === "<=" && !(aNum <= bNum)) return false;
        }
        return true;
      }

      case "if": {
        var condVal = evalExpr(args[0], ctx);
        if (isNotAnswered(condVal)) return NOT_ANSWERED;
        return condVal !== false && condVal !== null ? evalExpr(args[1], ctx) : evalExpr(args[2], ctx);
      }

      case "+":
      case "-":
      case "*":
      case "/": {
        var mathArgs = args.map(function (a) { return evalExpr(a, ctx); });
        if (mathArgs.some(isInvalidNumArg)) return NOT_ANSWERED;
        var mNums = mathArgs.map(coerceNum);
        if (mNums.length === 0) return op === "+" ? 0 : op === "*" ? 1 : 0;
        if (op === "+") return mNums.reduce(function (a, b) { return a + b; }, 0);
        if (op === "*") return mNums.reduce(function (a, b) { return a * b; }, 1);
        if (op === "-") {
          return mNums.length === 1 ? -mNums[0] : mNums.slice(1).reduce(function (a, b) { return a - b; }, mNums[0]);
        }
        // "/" matches core.clj FIX B8: denominator 0 -> :not-answered; unary 1/x supported too
        if (mNums.length === 1) {
          return mNums[0] === 0 ? NOT_ANSWERED : 1.0 / mNums[0];
        }
        var resDiv = mNums[0];
        for (var di = 1; di < mNums.length; di++) {
          if (mNums[di] === 0) return NOT_ANSWERED;
          resDiv = resDiv / mNums[di];
        }
        return resDiv;
      }

      case "mod": {
        var v1 = evalExpr(args[0], ctx);
        var v2 = evalExpr(args[1], ctx);
        if (isNotAnswered(v1) || isNotAnswered(v2)) return NOT_ANSWERED;
        var aMod = coerceNum(v1 || 0);
        var bMod = coerceNum(v2 || 1);
        if (bMod === 0) return NOT_ANSWERED;
        // Clojure mod always takes sign of divisor
        return ((aMod % bMod) + bMod) % bMod;
      }

      case "str": {
        var sArgs = args.map(function (a) { return evalExpr(a, ctx); });
        if (sArgs.some(isNotAnswered)) return NOT_ANSWERED;
        return sArgs.map(function (x) { return x === null ? "" : String(x); }).join("");
      }

      case "str/includes?":
      case "contains": {
        var s1 = evalExpr(args[0], ctx);
        var s2 = evalExpr(args[1], ctx);
        if (isNotAnswered(s1) || isNotAnswered(s2) || s1 === null || s2 === null) return NOT_ANSWERED;
        return String(s1).indexOf(String(s2)) !== -1;
      }

      case "str/lower-case": {
        var sl = evalExpr(args[0], ctx);
        return isNotAnswered(sl) ? NOT_ANSWERED : String(sl).toLowerCase();
      }

      case "str/upper-case": {
        var su = evalExpr(args[0], ctx);
        return isNotAnswered(su) ? NOT_ANSWERED : String(su).toUpperCase();
      }

      case "starts-with": {
        var sw = evalExpr(args[0], ctx);
        var swSub = evalExpr(args[1], ctx);
        if (isNotAnswered(sw)) return NOT_ANSWERED;
        return typeof sw === "string" && sw.indexOf(String(swSub)) === 0;
      }

      case "ends-with": {
        var ew = evalExpr(args[0], ctx);
        var ewSub = evalExpr(args[1], ctx);
        if (isNotAnswered(ew)) return NOT_ANSWERED;
        var subStr = String(ewSub);
        return typeof ew === "string" && ew.slice(-subStr.length) === subStr;
      }

      case "matches": {
        var ms = evalExpr(args[0], ctx);
        var pat = evalExpr(args[1], ctx);
        if (isNotAnswered(ms)) return NOT_ANSWERED;
        if (typeof ms !== "string") return false;
        try {
          var re = new RegExp("^(?:" + String(pat) + ")$");
          return re.test(ms);
        } catch (_) {
          return false;
        }
      }

      case "count": {
        var col = evalExpr(args[0], ctx);
        if (isNotAnswered(col)) return NOT_ANSWERED;
        if (col instanceof BbSet) return col.items.length;
        if (Array.isArray(col) || typeof col === "string") return col.length;
        if (isPlainMap(col)) return Object.keys(col).length;
        return 0;
      }

      case "first": {
        var cf = evalExpr(args[0], ctx);
        if (isNotAnswered(cf)) return NOT_ANSWERED;
        if (cf instanceof BbSet) return cf.items.length ? cf.items[0] : null;
        if (Array.isArray(cf) || typeof cf === "string") return cf.length ? cf[0] : null;
        return null;
      }

      case "concat": {
        var cArgs = args.map(function (a) { return evalExpr(a, ctx); });
        if (cArgs.some(isNotAnswered)) return NOT_ANSWERED;
        var outArr = [];
        for (var k = 0; k < cArgs.length; k++) {
          var part = cArgs[k];
          if (part instanceof BbSet) outArr = outArr.concat(part.items);
          else if (Array.isArray(part)) outArr = outArr.concat(part);
        }
        return outArr;
      }

      case "array": {
        var aArgs = args.map(function (a) { return evalExpr(a, ctx); });
        return aArgs.some(isNotAnswered) ? NOT_ANSWERED : aArgs;
      }

      case "exists": {
        var rawArg = args[0];
        var rawK = isKw(rawArg) ? rawArg : evalExpr(rawArg, ctx);
        var keyName = isKw(rawK) ? rawK.fqn : String(rawK || "").replace(/^:/, "");
        var ev = hasKey(ctx.selectedByUser, keyName)
          ? ctx.selectedByUser[keyName]
          : getFromMap(ctx.HiddenVar, keyName);
        var present = ev !== null && ev !== undefined && !isNotAnswered(ev);
        if (ctx.solver) return present ? true : NOT_ANSWERED;
        return Boolean(present);
      }

      case "present": {
        var pv = evalExpr(args[0], ctx);
        return pv !== null && pv !== undefined && !isNotAnswered(pv);
      }

      case "is-true": {
        var it = evalExpr(args[0], ctx);
        return isNotAnswered(it) ? NOT_ANSWERED : it === true;
      }

      case "is-false": {
        var ifl = evalExpr(args[0], ctx);
        return isNotAnswered(ifl) ? NOT_ANSWERED : ifl === false;
      }

      case "between": {
        var bVals = args.slice(0, 3).map(function (a) { return evalExpr(a, ctx); });
        if (bVals.some(isInvalidNumArg)) return NOT_ANSWERED;
        var bv = coerceNum(bVals[0]), blo = coerceNum(bVals[1]), bhi = coerceNum(bVals[2]);
        return bv >= blo && bv <= bhi;
      }

      case "in":
      case "not-in": {
        var iv = evalExpr(args[0], ctx);
        var icoll = evalExpr(args[1], ctx);
        if (isNotAnswered(iv)) return NOT_ANSWERED;
        var foundIn = icoll instanceof BbSet
          ? icoll.has(iv)
          : Array.isArray(icoll) && icoll.some(function (el) { return ednEq(el, iv); });
        return op === "in" ? foundIn : !foundIn;
      }

      case "contains?":
      case "contains-item": {
        var cColl = evalExpr(args[0], ctx);
        var cItem = evalExpr(args[1], ctx);
        if (isNotAnswered(cColl) || isNotAnswered(cItem)) return NOT_ANSWERED;
        if (cColl instanceof BbSet) return cColl.has(cItem);
        if (Array.isArray(cColl)) return cColl.some(function (el) { return ednEq(el, cItem); });
        return false;
      }

      case "includes-all": {
        var iaColl = evalExpr(args[0], ctx);
        var iaItems = evalExpr(args[1], ctx);
        if (isNotAnswered(iaColl) || isNotAnswered(iaItems)) return NOT_ANSWERED;
        var targetArr = iaItems instanceof BbSet ? iaItems.items : Array.isArray(iaItems) ? iaItems : [];
        var haystack = iaColl instanceof BbSet ? iaColl.items : Array.isArray(iaColl) ? iaColl : [];
        return targetArr.every(function (needle) {
          return haystack.some(function (el) { return ednEq(el, needle); });
        });
      }

      case "is-empty": {
        var ie = evalExpr(args[0], ctx);
        if (isNotAnswered(ie)) return NOT_ANSWERED;
        if (ie instanceof BbSet) return ie.items.length === 0;
        if (Array.isArray(ie) || typeof ie === "string") return ie.length === 0;
        if (isPlainMap(ie)) return Object.keys(ie).length === 0;
        return !ie;
      }

      case "within-days": {
        var wdDate = evalExpr(args[0], ctx);
        var wdDays = coerceNum(evalExpr(args[1], ctx));
        if (isNotAnswered(wdDate) || wdDate === null || wdDate === undefined) return NOT_ANSWERED;
        var parsedTarget = parseDateLike(wdDate);
        if (!parsedTarget) return NOT_ANSWERED;
        var nowD = new Date();
        var todayLocal = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate());
        var diffDays = Math.round((parsedTarget.getTime() - todayLocal.getTime()) / 86400000);
        return diffDays >= 0 && diffDays <= wdDays;
      }

      default:
        return false;
    }
  }

  function visibleByShowIf(showIf, ctx) {
    if (showIf === null || showIf === undefined) return true;
    var res = evalExpr(showIf, ctx);
    return res !== null && res !== undefined && res !== false && !isNotAnswered(res);
  }

  function interpolateString(text, ctx) {
    if (typeof text !== "string") return text;
    return text.replace(/\{\{(.+?)\}\}/g, function (_, inner) {
      var trimmed = inner.trim();
      var splitMatch = trimmed.match(/^(.*?)\s*\|\s*default:\s*(.+)$/);
      var varPart = splitMatch ? splitMatch[1].trim() : trimmed;
      var fallback = splitMatch ? splitMatch[2].trim() : null;
      if (fallback && fallback.length >= 2 &&
          ((fallback.charAt(0) === '"' && fallback.slice(-1) === '"') ||
           (fallback.charAt(0) === "'" && fallback.slice(-1) === "'"))) {
        fallback = fallback.slice(1, -1);
      }
      var expr;
      try {
        expr = parseEdn(varPart);
      } catch (_) {
        expr = varPart;
      }
      var val = Array.isArray(expr)
        ? evalExpr(expr, ctx)
        : resolveVarValue(varPart, ctx);

      if ((val === null || val === undefined || isNotAnswered(val)) && fallback !== null) {
        return String(fallback);
      }
      if (val === null || val === undefined || isNotAnswered(val)) return "";
      if (isKw(val)) return val.name;
      return String(val);
    });
  }

  function resolveLabel(labelDef, ctx) {
    if (typeof labelDef === "string") return interpolateString(labelDef, ctx);
    if (Array.isArray(labelDef)) {
      for (var i = 0; i < labelDef.length; i++) {
        var entry = labelDef[i];
        if (isPlainMap(entry) && visibleByShowIf(entry["show-if"], ctx)) {
          return interpolateString(entry.text || "", ctx);
        }
      }
      return "";
    }
    return labelDef === null || labelDef === undefined ? "" : String(labelDef);
  }

  function evalActionPure(action, ctx) {
    if (!Array.isArray(action) || action.length === 0) return ctx;
    var op = isKw(action[0]) ? action[0].fqn : String(action[0]);
    if (op === "set") {
      var varKey = ednStrVal(action[1]).replace(/^:/, "");
      var val = evalExpr(action[2], ctx);
      var nextHidden = Object.assign({}, ctx.HiddenVar || {});
      nextHidden[varKey] = val;
      return Object.assign({}, ctx, { HiddenVar: nextHidden });
    }
    return ctx;
  }

  function evalActionsPure(actions, ctx) {
    if (!Array.isArray(actions)) return ctx;
    return actions.reduce(function (acc, act) {
      return evalActionPure(act, acc);
    }, ctx);
  }

  var BbExpr = {
    resolveVar: resolveVarValue,
    eval: evalExpr,
    isVisible: visibleByShowIf,
    interpolate: interpolateString,
    resolveLabel: resolveLabel,
    evalActions: evalActionsPure
  };

  /* =========================================================================
     3. FIELD HELPERS, VALIDATION & OPTION ENCODING
     ========================================================================= */

  function fieldIdStr(field) {
    var raw = field.id || field.name;
    return raw ? ednStrVal(raw) : "";
  }

  function fieldTypeStr(field) {
    return field && field.type ? ednStrVal(field.type).toLowerCase() : "text";
  }

  function normalizeOptions(field) {
    var opts = Array.isArray(field.options) ? field.options : [];
    return opts.map(function (opt) {
      var raw = isPlainMap(opt)
        ? (Object.prototype.hasOwnProperty.call(opt, "value") ? opt.value : opt.label)
        : opt;
      var label = isPlainMap(opt)
        ? String(opt.label !== undefined ? opt.label : ednStrVal(raw))
        : (isKw(raw) ? raw.name : String(raw));
      return {
        raw: raw,
        token: stringifyEdn(raw),
        label: label,
        note: isPlainMap(opt) && opt.note ? String(opt.note) : ""
      };
    });
  }

  function parseFieldValue(raw, typeStr) {
    if (raw === null || raw === undefined) return null;
    if (typeStr === "multiselect") {
      if (!Array.isArray(raw)) return [];
      return raw.map(function (tok) {
        return typeof tok === "string" ? parseEdnSafe(tok) : tok;
      });
    }
    if (typeStr === "select" || typeStr === "radio" || typeStr === "boolean") {
      return typeof raw === "string" ? parseEdnSafe(raw) : raw;
    }
    var isText = typeStr === "text" || typeStr === "textarea" || typeStr === "long_text" || typeStr === "string";
    if (typeof raw === "string" && !raw.trim() && !isText) return null;
    if (typeStr === "number" || typeStr === "integer" || typeStr === "float" ||
        typeStr === "slider" || typeStr === "vas" || typeStr === "rating") {
      var n = Number(raw);
      return Number.isFinite(n) ? n : null;
    }
    return raw;
  }

  function parseEdnSafe(strVal) {
    if (typeof strVal !== "string") return strVal;
    try {
      return parseEdn(strVal);
    } catch (_) {
      return strVal;
    }
  }

  function validateFieldInput(field, rawValue) {
    var ftype = fieldTypeStr(field);
    if (ftype === "hidden" || ftype === "info") return null;
    var req = field.required === true;

    if (ftype === "multiselect") {
      var arr = Array.isArray(rawValue) ? rawValue : [];
      if (req && arr.length === 0) return "Vui lòng chọn ít nhất một phương án.";
      return null;
    }

    var empty = rawValue === null || rawValue === undefined ||
                (typeof rawValue === "string" && rawValue.trim() === "");
    if (req && empty) return "Trường này là bắt buộc.";
    if (empty) return null;

    if (ftype === "number" || ftype === "integer" || ftype === "float" ||
        ftype === "slider" || ftype === "vas" || ftype === "rating") {
      var n = Number(rawValue);
      if (!Number.isFinite(n)) return "Vui lòng nhập một số hợp lệ.";
      if (typeof field.min === "number" && n < field.min) {
        return "Giá trị tối thiểu là " + field.min + ".";
      }
      if (typeof field.max === "number" && n > field.max) {
        return "Giá trị tối đa là " + field.max + ".";
      }
    }

    if (field.regex && (ftype === "text" || ftype === "textarea" || ftype === "string")) {
      try {
        var re = new RegExp("^(?:" + String(field.regex) + ")$");
        if (!re.test(String(rawValue))) {
          return field.regexError || "Giá trị chưa đúng định dạng yêu cầu.";
        }
      } catch (_) {}
    }
    return null;
  }

  /* =========================================================================
     4. ALPINE.JS HEADLESS COMPONENT (bbForm)
     ========================================================================= */

  function createBbFormData(cfg) {
    var conf = cfg || {};
    return {
      id: conf.id || "bf-1",
      schemaId: conf.schemaId || "",
      title: conf.title || "",
      view: conf.view === "all" || conf.view === "step" ? conf.view : (conf.run === "server" ? "step" : "all"),
      run: conf.run === "server" ? "server" : "local",
      save: conf.save === "pocketbase" ? "pocketbase" : "off",
      tools: conf.tools === "player" ? "player" : "none",
      apiEndpoint: String(conf.apiEndpoint || "").replace(/\/+$/, ""),
      pbEndpoint: String(conf.pbEndpoint || "").replace(/\/+$/, ""),
      site: conf.site || "",
      pageSlug: conf.pageSlug || (typeof window !== "undefined" && window.location ? window.location.pathname : "/"),

      // UI & Protocol state
      ready: false,
      loading: false,
      status: "ask", // 'ask' | 'pending' | 'done' | 'error'
      errorMessage: "",
      fieldErrors: {},
      canBack: false,
      stateToken: "",
      progress: { step: 1, estimatedRemaining: 1, percent: 0 },

      // Schema (run='local')
      localSchema: null,
      localDraft: {},       // keyed by fieldId -> DOM token (select/radio/bool) or raw input/token array (multiselect)
      localAnswers: {},     // keyed by fieldId -> typed EDN value
      localStepLog: {},     // keyed by fieldId -> { id, value, answeredAt, durationMs }
      localHistory: [],     // ordered answered fieldIds for view='step'
      visibleQuestions: [], // serialized descriptors for template rendering
      visibleInfos: [],     // array of strings
      currentQuestion: null,

      // Shared Output / Server State
      stepInput: null,      // bound value for active step question (token for select/bool, array of tokens for multi, primitive otherwise)
      batchInputs: {},      // bound values for server view='all'
      publicFacts: [],
      historyList: [],
      conclusion: null,
      artifacts: [],
      archivedRecordId: null,
      saveState: "idle",    // 'idle' | 'saving' | 'saved' | 'failed'
      pendingJob: null,

      // Timing
      startedAt: 0,
      stepStartedAt: 0,
      _pollTimer: null,

      init: function () {
        this.startedAt = Date.now();
        this.stepStartedAt = Date.now();
        if (this.run === "server") {
          return this.startServerSession();
        }
        this.initLocalSchema();
        return Promise.resolve();
      },

      destroy: function () {
        if (this._pollTimer) {
          clearTimeout(this._pollTimer);
          this._pollTimer = null;
        }
      },

      /* ─── LOCAL MODE ─── */
      initLocalSchema: function () {
        try {
          var rawEl = this.$refs && this.$refs.schema;
          var rawText = rawEl ? rawEl.textContent : (conf.schemaEdn || "");
          if (!rawText || !rawText.trim()) {
            throw new Error("Không tìm thấy schema EDN cho chế độ local.");
          }
          var parsed = parseEdn(rawText);
          if (!isPlainMap(parsed)) throw new Error("Schema EDN không hợp lệ.");
          this.localSchema = parsed;
          if (!this.title && parsed.title) this.title = String(parsed.title);
          this.localAnswers = {};
          this.localDraft = {};
          this.localHistory = [];
          this.localStepLog = {};

          // Pre-populate explicit static defaults for view='all' when helpful (not auto-submitting step)
          var stages = Array.isArray(parsed.stages) ? parsed.stages : [{ fields: parsed.fields || [] }];
          var allFields = [];
          for (var si = 0; si < stages.length; si++) {
            var stFields = Array.isArray(stages[si].fields) ? stages[si].fields : [];
            for (var fi = 0; fi < stFields.length; fi++) allFields.push(stFields[fi]);
          }
          for (var i = 0; i < allFields.length; i++) {
            var f = allFields[i];
            var fid = fieldIdStr(f);
            var ft = fieldTypeStr(f);
            if (!fid || ft === "hidden" || ft === "info") continue;
            if (ft === "multiselect") {
              this.localDraft[fid] = [];
            } else {
              this.localDraft[fid] = "";
            }
          }

          this.recomputeLocal();
          this.ready = true;
        } catch (err) {
          this.status = "error";
          this.errorMessage = err && err.message ? err.message : "Lỗi phân tích schema EDN.";
          this.ready = true;
        }
      },

      evaluateLocalStages: function (typedAnswers) {
        var schema = this.localSchema;
        var stages = Array.isArray(schema.stages) ? schema.stages : [{ fields: schema.fields || [] }];
        var initHidden = isPlainMap(schema.variables) ? Object.assign({}, schema.variables) : {};
        var ctx = {
          selectedByUser: Object.assign({}, typedAnswers),
          HiddenVar: initHidden
        };
        var allFields = [];

        // Pass 1: stages -> :on-begin -> visible fields (:hidden, :actions, :info) -> :on-complete
        for (var si = 0; si < stages.length; si++) {
          var st = stages[si];
          if (st["on-begin"]) ctx = evalActionsPure(st["on-begin"], ctx);
          var sFields = Array.isArray(st.fields) ? st.fields : [];
          for (var fi = 0; fi < sFields.length; fi++) {
            var field = sFields[fi];
            allFields.push(field);
            var fk = fieldIdStr(field);
            var ftype = fieldTypeStr(field);
            if (!visibleByShowIf(field["show-if"], ctx)) {
              if (fk) delete ctx.selectedByUser[fk];
              continue;
            }
            if (ftype === "hidden" && fk) {
              ctx.selectedByUser[fk] = evalExpr(field.value, ctx);
            }
            if (field.actions) {
              ctx = evalActionsPure(field.actions, ctx);
            }
            if (ftype === "info" && fk) {
              ctx.selectedByUser[fk] = resolveLabel(field.label, ctx);
            }
          }
          if (st["on-complete"]) ctx = evalActionsPure(st["on-complete"], ctx);
        }

        // Pass 2: refresh :hidden & :info only (do NOT re-run cumulative actions)
        var visQ = [];
        var visInfo = [];
        for (var j = 0; j < allFields.length; j++) {
          var fld = allFields[j];
          var k = fieldIdStr(fld);
          var ft = fieldTypeStr(fld);
          if (!visibleByShowIf(fld["show-if"], ctx)) {
            if (k) delete ctx.selectedByUser[k];
            continue;
          }
          if (ft === "hidden" && k) {
            ctx.selectedByUser[k] = evalExpr(fld.value, ctx);
          } else if (ft === "info") {
            var resolvedTxt = resolveLabel(fld.label, ctx);
            if (k) ctx.selectedByUser[k] = resolvedTxt;
            if (resolvedTxt) visInfo.push(String(resolvedTxt));
          } else if (k) {
            visQ.push(this.toFieldDescriptor(fld, ctx));
          }
        }

        return { context: ctx, visibleQuestions: visQ, visibleInfos: visInfo };
      },

      toFieldDescriptor: function (field, ctx) {
        var fid = fieldIdStr(field);
        var ftype = fieldTypeStr(field);
        return {
          id: fid,
          type: ftype,
          label: resolveLabel(field.label, ctx),
          hint: field.hint ? String(field.hint) : "",
          placeholder: field.placeholder ? String(field.placeholder) : "",
          required: field.required === true,
          guarded: Boolean(field.guarded || field.critical || field.sensitive),
          min: typeof field.min === "number" ? field.min : null,
          max: typeof field.max === "number" ? field.max : null,
          step: typeof field.step === "number" ? field.step : null,
          regex: field.regex ? String(field.regex) : null,
          regexError: field.regexError ? String(field.regexError) : null,
          options: normalizeOptions(field),
          _rawField: field
        };
      },

      draftToTypedValue: function (fieldDesc, draftVal) {
        var ftype = fieldDesc.type;
        if (ftype === "select" || ftype === "radio" || ftype === "boolean") {
          if (draftVal === "" || draftVal === null || draftVal === undefined) return null;
          return parseEdnSafe(String(draftVal));
        }
        if (ftype === "multiselect") {
          var arr = Array.isArray(draftVal) ? draftVal : [];
          return arr.map(parseEdnSafe);
        }
        return parseFieldValue(draftVal, ftype);
      },

      recomputeLocal: function () {
        if (!this.localSchema) return;
        var res = this.evaluateLocalStages(this.localAnswers);
        this.visibleQuestions = res.visibleQuestions;
        this.visibleInfos = res.visibleInfos;

        var visibleIds = {};
        for (var vi = 0; vi < this.visibleQuestions.length; vi++) {
          visibleIds[this.visibleQuestions[vi].id] = this.visibleQuestions[vi];
        }

        // Prune localHistory if earlier branch became hidden
        var keptHist = [];
        for (var hi = 0; hi < this.localHistory.length; hi++) {
          var hid = this.localHistory[hi];
          if (visibleIds[hid]) keptHist.push(hid);
        }
        this.localHistory = keptHist;

        this.historyList = this.localHistory.map(function (id, idx) {
          var desc = visibleIds[id];
          var log = this.localStepLog[id] || {};
          return {
            step: idx + 1,
            id: id,
            label: desc ? desc.label : id,
            value: this.displayAnswer(desc, this.localAnswers[id]),
            durationMs: log.durationMs || 0
          };
        }.bind(this));

        this.publicFacts = this.historyList.map(function (h) {
          return { id: h.id, label: h.label, value: h.value };
        });

        if (this.view === "step") {
          var answeredSet = {};
          for (var ai = 0; ai < this.localHistory.length; ai++) {
            answeredSet[this.localHistory[ai]] = true;
          }
          var unanswered = this.visibleQuestions.filter(function (q) {
            return !answeredSet[q.id];
          });
          this.canBack = this.localHistory.length > 0;

          if (unanswered.length === 0) {
            this.status = "done";
            this.currentQuestion = null;
            this.progress = {
              step: this.localHistory.length,
              estimatedRemaining: 0,
              percent: 100
            };
            this.conclusion = {
              severity: "info",
              title: this.title || "Hoàn tất",
              infoBlocks: this.visibleInfos.slice()
            };
          } else {
            this.status = "ask";
            this.currentQuestion = unanswered[0];
            var qid = this.currentQuestion.id;
            var existingDraft = this.localDraft[qid];
            this.stepInput = this.currentQuestion.type === "multiselect"
              ? (Array.isArray(existingDraft) ? existingDraft.slice() : [])
              : (existingDraft !== undefined && existingDraft !== null ? existingDraft : "");
            var totalEst = this.localHistory.length + unanswered.length;
            this.progress = {
              step: this.localHistory.length + 1,
              estimatedRemaining: unanswered.length,
              percent: Math.min(99, Math.round((this.localHistory.length / Math.max(1, totalEst)) * 100))
            };
          }
        } else {
          // view === 'all'
          this.canBack = false;
          if (this.status !== "done") this.status = "ask";
        }
      },

      onLocalFieldInput: function (fid) {
        var self = this;
        var q = this.visibleQuestions.find(function (item) { return item.id === fid; });
        if (!q) {
          // Field might already be in schema but recomputing
          var pre = this.evaluateLocalStages(this.localAnswers);
          q = pre.visibleQuestions.find(function (item) { return item.id === fid; });
        }
        if (!q) return;

        var now = Date.now();
        var typed = this.draftToTypedValue(q, this.localDraft[fid]);
        if (typed === null || (q.type === "text" && typed === "")) {
          delete this.localAnswers[fid];
        } else {
          this.localAnswers[fid] = typed;
        }
        delete this.fieldErrors[fid];

        this.localStepLog[fid] = {
          id: fid,
          value: typed,
          answeredAt: new Date(now).toISOString(),
          durationMs: Math.max(1, now - this.stepStartedAt)
        };
        if (this.localHistory.indexOf(fid) === -1 && typed !== null) {
          this.localHistory.push(fid);
        }
        this.stepStartedAt = now;
        self.recomputeLocal();
      },

      displayAnswer: function (desc, val) {
        if (val === null || val === undefined) return "";
        if (Array.isArray(val)) {
          return val.map(function (x) { return ednStrVal(x); }).join(", ");
        }
        if (desc && Array.isArray(desc.options)) {
          for (var i = 0; i < desc.options.length; i++) {
            if (ednEq(desc.options[i].raw, val)) return desc.options[i].label;
          }
        }
        if (typeof val === "boolean") return val ? "Có" : "Không";
        return ednStrVal(val);
      },

      submitLocalStep: function () {
        if (!this.currentQuestion) return;
        var q = this.currentQuestion;
        var typed = this.draftToTypedValue(q, this.stepInput);
        var err = validateFieldInput(q, typed);
        if (err) {
          this.fieldErrors = Object.assign({}, this.fieldErrors);
          this.fieldErrors[q.id] = err;
          return;
        }
        var now = Date.now();
        this.fieldErrors = {};
        this.localDraft[q.id] = q.type === "multiselect" && Array.isArray(this.stepInput)
          ? this.stepInput.slice()
          : this.stepInput;
        if (typed === null) {
          delete this.localAnswers[q.id];
        } else {
          this.localAnswers[q.id] = typed;
        }
        this.localStepLog[q.id] = {
          id: q.id,
          value: typed,
          answeredAt: new Date(now).toISOString(),
          durationMs: Math.max(1, now - this.stepStartedAt)
        };
        if (this.localHistory.indexOf(q.id) === -1) {
          this.localHistory.push(q.id);
        }
        this.stepStartedAt = now;
        this.recomputeLocal();

        if (this.status === "done" && this.save === "pocketbase") {
          this.saveLocalToPocketBase();
        }
      },

      submitLocalAll: function () {
        var errs = {};
        var orderedHist = [];
        for (var i = 0; i < this.visibleQuestions.length; i++) {
          var q = this.visibleQuestions[i];
          var typed = this.draftToTypedValue(q, this.localDraft[q.id]);
          var err = validateFieldInput(q, typed);
          if (err) {
            errs[q.id] = err;
          } else if (typed !== null) {
            this.localAnswers[q.id] = typed;
            orderedHist.push(q.id);
            if (!this.localStepLog[q.id]) {
              this.localStepLog[q.id] = {
                id: q.id,
                value: typed,
                answeredAt: new Date().toISOString(),
                durationMs: 0
              };
            }
          }
        }
        if (Object.keys(errs).length > 0) {
          this.fieldErrors = errs;
          return;
        }
        this.fieldErrors = {};
        this.localHistory = orderedHist;
        this.recomputeLocal();
        this.status = "done";
        this.conclusion = {
          severity: "info",
          title: this.title || "Đã hoàn tất",
          infoBlocks: this.visibleInfos.slice()
        };
        if (this.save === "pocketbase") {
          this.saveLocalToPocketBase();
        }
      },

      saveLocalToPocketBase: function () {
        if (this.saveState === "saving" || this.saveState === "saved") return Promise.resolve(false);
        this.saveState = "saving";
        var valuesObj = {};
        var stepsLog = [];
        for (var i = 0; i < this.localHistory.length; i++) {
          var fid = this.localHistory[i];
          var rawV = this.localAnswers[fid];
          valuesObj[fid] = isKw(rawV) ? ":" + rawV.fqn : Array.isArray(rawV)
            ? rawV.map(function (x) { return isKw(x) ? ":" + x.fqn : x; })
            : rawV;
          var entry = this.localStepLog[fid] || { id: fid, value: rawV };
          stepsLog.push({
            step: i + 1,
            id: fid,
            value: valuesObj[fid],
            answered_at: entry.answeredAt || new Date().toISOString(),
            duration_ms: entry.durationMs || 0
          });
        }
        var totalMs = Math.max(1, Date.now() - this.startedAt);
        var record = {
          form_id: this.schemaId || ednStrVal(this.localSchema && this.localSchema.id) || this.id,
          run_mode: "local",
          view_mode: this.view,
          site: this.site,
          page_slug: this.pageSlug,
          total_duration_ms: totalMs,
          payload: {
            "archive-version": "bbform-archive/v1",
            "record-type": "form-submission",
            values: valuesObj,
            "steps-log": stepsLog,
            "public-outcome": {
              title: this.conclusion ? this.conclusion.title : this.title,
              info: this.visibleInfos
            }
          }
        };

        var self = this;
        var submitFn = typeof window !== "undefined" && typeof window.submitFormRecord === "function"
          ? window.submitFormRecord(record, this.pbEndpoint)
          : (typeof window !== "undefined" && typeof window.trackInteraction === "function"
              ? window.trackInteraction("form", record.form_id, "submit", record.payload)
              : Promise.resolve(false));

        return Promise.resolve(submitFn).then(function (ok) {
          self.saveState = ok ? "saved" : "failed";
          return ok;
        });
      },

      /* ─── SERVER MODE (bbform-wire/v1 over EDN) ─── */
      startServerSession: function () {
        var self = this;
        this.loading = true;
        this.errorMessage = "";
        var slug = encodeURIComponent(String(this.schemaId || "").replace(/\//g, "__"));
        var reqBody = stringifyEdn({
          protocol: "bbform-wire/v1",
          view: kw(this.view),
          tools: kw(this.tools),
          intent: kw("start")
        });

        return this._wireFetch(this.apiEndpoint + "/api/v1/forms/" + slug + "/start", "POST", reqBody)
          .then(function (resp) {
            self.applyServerResponse(resp);
            self.ready = true;
          })
          .catch(function (err) {
            self.status = "error";
            self.errorMessage = (err && err.message) || "Không thể kết nối máy chủ suy diễn.";
            self.ready = true;
          })
          .finally(function () {
            self.loading = false;
          });
      },

      sendServerStep: function (intentKw, extraPayload) {
        var self = this;
        this.loading = true;
        this.errorMessage = "";
        var slug = encodeURIComponent(String(this.schemaId || "").replace(/\//g, "__"));
        var msg = Object.assign({
          protocol: "bbform-wire/v1",
          view: kw(this.view),
          tools: kw(this.tools),
          intent: kw(intentKw),
          "state-token": this.stateToken
        }, extraPayload || {});

        return this._wireFetch(this.apiEndpoint + "/api/v1/forms/" + slug + "/step", "POST", stringifyEdn(msg))
          .then(function (resp) {
            self.applyServerResponse(resp);
          })
          .catch(function (err) {
            self.errorMessage = (err && err.message) || "Lỗi trao đổi dữ liệu với máy chủ.";
            self.status = "error";
          })
          .finally(function () {
            self.loading = false;
          });
      },

      submitServerStep: function () {
        if (!this.currentQuestion || this.loading) return;
        var q = this.currentQuestion;
        var typed = this.draftToTypedValue(q, this.stepInput);
        var err = validateFieldInput(q, typed);
        if (err) {
          this.fieldErrors = Object.assign({}, this.fieldErrors);
          this.fieldErrors[q.id] = err;
          return;
        }
        var now = Date.now();
        var dur = Math.max(1, now - this.stepStartedAt);
        this.fieldErrors = {};
        return this.sendServerStep("answer", {
          answer: {
            id: kw(q.id),
            value: typed,
            "answered-at": new Date(now).toISOString(),
            "duration-ms": dur
          }
        });
      },

      collectServerBatchAnswers: function () {
        var nowIso = new Date().toISOString();
        var items = [];
        for (var i = 0; i < this.visibleQuestions.length; i++) {
          var q = this.visibleQuestions[i];
          var typed = this.draftToTypedValue(q, this.batchInputs[q.id]);
          if (typed !== null && !(q.type === "multiselect" && Array.isArray(typed) && typed.length === 0)) {
            items.push({
              id: kw(q.id),
              value: typed,
              "answered-at": nowIso
            });
          }
        }
        return items;
      },

      onServerBatchChange: function () {
        if (this.run !== "server" || this.view !== "all" || this.loading) return;
        return this.sendServerStep("batch", {
          answers: this.collectServerBatchAnswers()
        });
      },

      submitServerAll: function () {
        if (this.run !== "server" || this.loading) return;
        var errs = {};
        for (var i = 0; i < this.visibleQuestions.length; i++) {
          var q = this.visibleQuestions[i];
          var typed = this.draftToTypedValue(q, this.batchInputs[q.id]);
          var err = validateFieldInput(q, typed);
          if (err) errs[q.id] = err;
        }
        if (Object.keys(errs).length > 0) {
          this.fieldErrors = errs;
          return;
        }
        this.fieldErrors = {};
        return this.sendServerStep("submit", {
          answers: this.collectServerBatchAnswers(),
          "submit?": true
        });
      },

      applyServerResponse: function (resp) {
        if (!isPlainMap(resp)) {
          this.status = "error";
          this.errorMessage = "Phản hồi máy chủ không đúng chuẩn EDN.";
          return;
        }
        var st = ednStrVal(resp.status).toLowerCase();
        if (resp["state-token"]) this.stateToken = String(resp["state-token"]);
        this.canBack = Boolean(resp["can-back"]);

        if (isPlainMap(resp.progress)) {
          this.progress = {
            step: Number(resp.progress.step || 1),
            estimatedRemaining: Number(resp.progress["estimated-remaining"] || 0),
            percent: Number(resp.progress.percent || 0)
          };
        }

        if (Array.isArray(resp["public-facts"])) {
          this.publicFacts = resp["public-facts"].map(function (pf) {
            return {
              id: ednStrVal(pf.id),
              label: String(pf.label || ednStrVal(pf.id)),
              value: Array.isArray(pf.value) ? pf.value.map(ednStrVal).join(", ") : ednStrVal(pf.value)
            };
          });
        }

        if (Array.isArray(resp.history)) {
          this.historyList = resp.history.map(function (h) {
            return {
              step: Number(h.step || 0),
              id: ednStrVal(h.id),
              label: String(h.label || ednStrVal(h.id)),
              value: Array.isArray(h.value) ? h.value.map(ednStrVal).join(", ") : ednStrVal(h.value),
              durationMs: Number(h["duration-ms"] || 0)
            };
          });
        }

        if (st === "ask") {
          this.status = "ask";
          this.fieldErrors = {};
          this.stepStartedAt = Date.now();
          if (Array.isArray(resp.questions)) {
            this.visibleQuestions = resp.questions.map(function (qf) {
              var desc = this.toFieldDescriptor(qf, {});
              if (this.batchInputs[desc.id] === undefined) {
                this.batchInputs[desc.id] = desc.type === "multiselect" ? [] : "";
              }
              return desc;
            }.bind(this));
            this.currentQuestion = null;
          } else if (isPlainMap(resp.question)) {
            var qd = this.toFieldDescriptor(resp.question, {});
            this.currentQuestion = qd;
            this.stepInput = qd.type === "multiselect" ? [] : "";
          }
          return;
        }

        if (st === "pending" && isPlainMap(resp.job)) {
          this.status = "pending";
          this.pendingJob = {
            id: String(resp.job.id || ""),
            message: String(resp.job.message || "Đang xử lý suy diễn..."),
            pollAfterMs: Number(resp.job["poll-after-ms"] || 800),
            timeoutMs: Number(resp.job["timeout-ms"] || 30000),
            startedPollAt: Date.now()
          };
          this.scheduleJobPoll();
          return;
        }

        if (st === "done") {
          this.status = "done";
          this.currentQuestion = null;
          this.pendingJob = null;
          if (isPlainMap(resp.conclusion)) {
            this.conclusion = {
              severity: ednStrVal(resp.conclusion.severity || "info"),
              title: String(resp.conclusion.title || this.title || "Kết quả"),
              infoBlocks: Array.isArray(resp.conclusion["info-blocks"])
                ? resp.conclusion["info-blocks"].map(String)
                : []
            };
          }
          this.artifacts = Array.isArray(resp.artifacts)
            ? resp.artifacts.map(function (a) {
                var u = String(a.url || "");
                var fullUrl = u.indexOf("/") === 0 && this.apiEndpoint ? this.apiEndpoint + u : u;
                return {
                  type: ednStrVal(a.type || "file"),
                  label: String(a.label || "Tải tệp"),
                  url: fullUrl
                };
              }.bind(this))
            : [];
          if (resp["archived-record-id"]) {
            this.archivedRecordId = String(resp["archived-record-id"]);
            this.saveState = "saved";
          }
          return;
        }

        // st === 'error'
        var errCode = ednStrVal(resp.code || "ERROR");
        if (errCode === "VALIDATION_FAILED" && resp["field-id"]) {
          var errFid = ednStrVal(resp["field-id"]);
          this.fieldErrors = Object.assign({}, this.fieldErrors);
          this.fieldErrors[errFid] = String(resp.message || "Giá trị không hợp lệ.");
          this.status = "ask";
          return;
        }
        this.status = "error";
        this.errorMessage = String(resp.message || "Đã xảy ra lỗi không xác định.");
      },

      scheduleJobPoll: function () {
        var self = this;
        if (!this.pendingJob) return;
        if (Date.now() - this.pendingJob.startedPollAt > this.pendingJob.timeoutMs) {
          this.status = "error";
          this.errorMessage = "Hết thời gian chờ tác vụ suy diễn trên máy chủ.";
          this.pendingJob = null;
          return;
        }
        this._pollTimer = setTimeout(function () {
          self._wireFetch(
            self.apiEndpoint + "/api/v1/jobs/" + encodeURIComponent(self.pendingJob.id),
            "GET",
            null
          )
            .then(function (resp) {
              self.applyServerResponse(resp);
            })
            .catch(function (err) {
              self.status = "error";
              self.errorMessage = (err && err.message) || "Không kiểm tra được tiến độ tác vụ.";
            });
        }, this.pendingJob.pollAfterMs);
      },

      _wireFetch: function (url, method, ednBody) {
        var fetchImpl = conf.fetchFn || (typeof window !== "undefined" && window.fetch && window.fetch.bind(window));
        if (!fetchImpl) return Promise.reject(new Error("Trình duyệt không hỗ trợ fetch."));
        var opts = {
          method: method,
          headers: {
            Accept: "application/edn",
            "Content-Type": "application/edn; charset=utf-8"
          }
        };
        if (ednBody !== null && ednBody !== undefined) opts.body = ednBody;
        return fetchImpl(url, opts).then(function (res) {
          return res.text().then(function (txt) {
            var parsed = null;
            try {
              parsed = parseEdn(txt);
            } catch (_) {
              throw new Error("HTTP " + res.status + ": Phản hồi không đọc được EDN.");
            }
            if (!res.ok && isPlainMap(parsed) && ednStrVal(parsed.status) === "error") {
              return parsed;
            }
            if (!res.ok) {
              throw new Error("HTTP " + res.status);
            }
            return parsed;
          });
        });
      },

      /* ─── NAVIGATION ACTIONS (COMMON FOR LOCAL & SERVER) ─── */
      goBack: function () {
        if (this.run === "server") {
          return this.sendServerStep("back");
        }
        if (this.localHistory.length === 0) return;
        var removedId = this.localHistory.pop();
        delete this.localAnswers[removedId];
        this.status = "ask";
        this.conclusion = null;
        this.fieldErrors = {};
        this.stepStartedAt = Date.now();
        this.recomputeLocal();
      },

      rewindTo: function (stepNum) {
        if (this.run === "server") {
          return this.sendServerStep("rewind", { step: Number(stepNum) });
        }
        var cut = Math.max(0, Number(stepNum) - 1);
        var dropped = this.localHistory.slice(cut);
        this.localHistory = this.localHistory.slice(0, cut);
        for (var i = 0; i < dropped.length; i++) {
          delete this.localAnswers[dropped[i]];
        }
        this.status = "ask";
        this.conclusion = null;
        this.fieldErrors = {};
        this.stepStartedAt = Date.now();
        this.recomputeLocal();
      },

      resetForm: function () {
        this.startedAt = Date.now();
        this.stepStartedAt = Date.now();
        this.saveState = "idle";
        this.conclusion = null;
        this.artifacts = [];
        this.fieldErrors = {};
        this.errorMessage = "";
        this.archivedRecordId = null;
        if (this.run === "server") {
          return this.startServerSession();
        }
        this.initLocalSchema();
      }
    };
  }

  function registerAlpine(AlpineObj) {
    if (AlpineObj && typeof AlpineObj.data === "function") {
      AlpineObj.data("bbForm", createBbFormData);
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("alpine:init", function () {
      if (typeof window !== "undefined" && window.Alpine) {
        registerAlpine(window.Alpine);
      }
    });
  }
  if (typeof window !== "undefined" && window.Alpine) {
    registerAlpine(window.Alpine);
  }

  var api = {
    BbEdn: BbEdn,
    BbExpr: BbExpr,
    validateFieldInput: validateFieldInput,
    parseFieldValue: parseFieldValue,
    normalizeOptions: normalizeOptions,
    createBbFormData: createBbFormData,
    registerAlpine: registerAlpine
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof root !== "undefined" && root) {
    root.BbForm = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
