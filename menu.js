/**
 * Game ids from the menu cards.
 * Works in Node (tests) and the browser (window.BeachMenu).
 */
(function (root) {
  "use strict";

  function gameIds(cards) {
    var ids = [];
    if (!cards) return ids;
    var i;
    for (i = 0; i < cards.length; i++) {
      var id = cards[i] && cards[i].dataset ? cards[i].dataset.game : "";
      if (id) ids.push(id);
    }
    return ids;
  }

  var BeachMenu = {
    gameIds: gameIds
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = BeachMenu;
  } else {
    root.BeachMenu = BeachMenu;
  }
})(typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : this);
