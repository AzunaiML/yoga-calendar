// Студии календаря. site — номер магазина Mindbody для ссылки на бронирование.
export const STUDIOS = [
  {
    key: 'yd',
    name: 'Yoga Dublin',
    widget: 'cd62716c9a4',
    site: 136128,
    place: (location) => location.name.replace(/^Yoga Dublin\s*[-–]\s*/i, '').trim(),
  },
  {
    key: 'yh',
    name: 'YogaHub',
    widget: '6a17732c475', // виджет страницы Camden, других локаций в нём нет
    site: 2487,
    accepts: (raw) => /camden/i.test(raw.location?.name ?? ''),
    place: () => 'Camden',
  },
];
