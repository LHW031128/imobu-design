/*
 * dc-lite.js
 * Runs the 이모부 home screens' template and logic outside the design canvas.
 * Supports {{ name }} holes in attributes and text, <sc-if value="{{ name }}"> blocks,
 * on<event>="{{ handler }}" listeners and ref="{{ callback }}".
 */
(function () {
  'use strict';

  var HOLE = /\{\{\s*([\w$]+)\s*\}\}/g;
  var ONLY = /^\s*\{\{\s*([\w$]+)\s*\}\}\s*$/;

  function read(vals, key) {
    if (key === 'true') return true;
    if (key === 'false') return false;
    if (key === 'null') return null;
    if (/^-?\d+(?:\.\d+)?$/.test(key)) return Number(key);
    return vals[key];
  }

  function fill(text, vals) {
    return text.replace(HOLE, function (_, key) {
      var v = read(vals, key);
      return v === undefined || v === null || v === false || typeof v === 'function' ? '' : String(v);
    });
  }

  class DCLogic {
    constructor(props) {
      this.props = props || {};
      this.state = {};
      this.__dcRender = null;
    }
    setState(patch, done) {
      var next = typeof patch === 'function' ? patch(this.state, this.props) : patch;
      this.state = Object.assign({}, this.state, next);
      if (this.__dcRender) this.__dcRender();
      if (typeof done === 'function') Promise.resolve().then(done);
    }
    renderVals() {
      return {};
    }
  }

  function mount(Component, tpl, props) {
    var inst = new Component(props || {});
    var frag = tpl.content.cloneNode(true);
    var binds = [];
    var refs = [];
    var vals = {};

    function bindAttrs(el) {
      Array.prototype.slice.call(el.attributes).forEach(function (attr) {
        if (attr.value.indexOf('{{') < 0) return;
        var name = attr.name;
        var only = ONLY.exec(attr.value);
        if (/^on[a-z]+$/.test(name)) {
          // event handler; the HTML parser lower-cases attribute names (onClick -> onclick)
          el.removeAttribute(name);
          if (!only) return;
          var key = only[1];
          el.addEventListener(name.slice(2), function (e) {
            var fn = vals[key];
            if (typeof fn === 'function') fn(e);
          });
        } else if (name === 'ref') {
          el.removeAttribute(name);
          if (only) refs.push({ el: el, key: only[1] });
        } else if (name === 'hint-placeholder-val') {
          el.removeAttribute(name);
        } else {
          var text = attr.value;
          binds.push(function () {
            if (!only) {
              el.setAttribute(name, fill(text, vals));
              return;
            }
            var v = read(vals, only[1]);
            if (typeof v === 'boolean' && name.indexOf('aria-') === 0) el.setAttribute(name, String(v));
            else if (v === true) el.setAttribute(name, '');
            else if (v === false || v === null || v === undefined) el.removeAttribute(name);
            else el.setAttribute(name, String(v));
          });
        }
      });
    }

    function walk(parent) {
      Array.prototype.slice.call(parent.childNodes).forEach(function (node) {
        if (node.nodeType === 3) {
          if (node.data.indexOf('{{') >= 0) {
            var text = node.data;
            binds.push(function () { node.data = fill(text, vals); });
          }
          return;
        }
        if (node.nodeType !== 1) return;
        if (node.localName === 'sc-if') {
          // the block's nodes live between two comment anchors; hidden nodes wait in a fragment
          var m = ONLY.exec(node.getAttribute('value') || '');
          var start = document.createComment('if');
          var end = document.createComment('/if');
          var stash = document.createDocumentFragment();
          var shown = true;
          binds.push(function () {
            var want = !!(m && read(vals, m[1]));
            if (want && !shown) {
              end.parentNode.insertBefore(stash, end);
              shown = true;
            } else if (!want && shown) {
              for (var x = start.nextSibling; x !== end;) {
                var nx = x.nextSibling;
                stash.appendChild(x);
                x = nx;
              }
              shown = false;
            }
          });
          walk(node);
          var p = node.parentNode;
          p.insertBefore(start, node);
          while (node.firstChild) p.insertBefore(node.firstChild, node);
          p.insertBefore(end, node);
          p.removeChild(node);
          return;
        }
        bindAttrs(node);
        walk(node);
      });
    }

    function render() {
      vals = inst.renderVals() || {};
      for (var i = 0; i < binds.length; i++) binds[i]();
    }

    walk(frag);
    var queued = false;
    inst.__dcRender = function () {
      if (queued) return;
      queued = true;
      Promise.resolve().then(function () {
        queued = false;
        render();
      });
    };
    render();
    tpl.parentNode.insertBefore(frag, tpl);
    refs.forEach(function (r) {
      var fn = vals[r.key];
      if (typeof fn === 'function') fn(r.el);
    });
    if (typeof inst.componentDidMount === 'function') inst.componentDidMount();
    return inst;
  }

  window.DCLogic = DCLogic;
  window.DCLite = { mount: mount };
})();
