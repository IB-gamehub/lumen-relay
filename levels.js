"use strict";

const SygnisLevels = (() => {
  const panel = (name, source = null, exit = null, seals = [], forbidden = []) => ({name, source, exit, seals, forbidden});
  const base = {
    front: panel("Перед"), back: panel("Зад"), right: panel("Право"),
    left: panel("Лево"), top: panel("Верх"), bottom: panel("Низ"),
  };
  return [
    {
      id: "tutorial", title: "Учебный куб", intro: "Одна руна зажигает две грани. Проведи оба луча через печати к выходам.",
      pairs: [["front", "back"], ["right", "left"], ["top", "bottom"]], mirrors: 2,
      panels: {
        front: panel("Перед", "A2", "D2", ["C2"]), back: panel("Зад", "D2", "A2", ["B2"]),
        right: panel("Право", "A2", "C3", ["B3"]), left: panel("Лево", "D2", "B3", ["B2"], ["C3"]),
        top: panel("Верх", "A2", "B2", ["A3"], ["C3"]), bottom: panel("Низ", "D2", "B3", ["C3"]),
      },
      hints: [
        "Начни с передней грани. Положение знаков на задней грани зеркальное.",
        "Зеркало на левой грани помогает обойти запрет. Правая грань при этом сохраняет свой маршрут.",
        "У верхней и нижней грани разные выходы. Используй второе зеркало, чтобы повернуть один из лучей.",
      ],
    },
    {
      id: "bridge", title: "Мостик", intro: "Направь луч на створку. В раскрытом положении она соединяет куб с площадкой выхода.",
      pairs: [["front", "back"]], mirrors: 1, hinge: true, sockets: ["B3", "C3"], mount: false,
      panels: {...base, front: panel("Перед", "A3"), back: panel("Зад", "D3", "A1", ["A2"]),
        flap: panel("Створка"), landing: panel("Площадка", null, "D1")},
      hints: ["Задняя копия ограничивает рисунок. Сверься с её печатью и выходом, затем проверь два гнезда зеркала спереди."],
    },
    {
      id: "carriage", title: "Каретка", intro: "Переставь створку на нужное ребро и соедини её с неподвижной площадкой.",
      pairs: [["front", "back"]], mirrors: 1, hinge: true, sockets: ["C3", "C2"], mount: true,
      panels: {...base, front: panel("Перед", "C4"), back: panel("Зад", "B4", "D1", ["C1"]),
        flap: panel("Створка"), landing: panel("Площадка", null, "D1")},
      hints: ["Площадка стоит справа внизу. Сравни раскрытое положение каретки на разных рёбрах."],
    },
  ];
})();

if (typeof module !== "undefined") module.exports = SygnisLevels;
