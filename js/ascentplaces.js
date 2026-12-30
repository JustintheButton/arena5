// The names of Ascent's places as rectangles on the floor [x0, z0, x1, z1, name], the first that holds a point wins. The
// rectangles are the map's own (data/maps/ascent.json setup_areas, ascentlook.js colours), the names those of the script
// that built it (.superpowers/ascent/build.py AREAS).
export const ASCENT_PLACES = [
  [-40.32, 53.01, -25.81, 62.08, "Boat house"],
  [-43.25, 5.3, -19.39, 53.29, "B site"],
  [-39.34, -57.48, -10.46, -34.88, "A site"],
  [-10.46, -50.22, -6, -44.64, "A arch"],
  [-53.29, -36.69, -33.48, -15.49, "Rafters"],
  [-33.76, -35.16, -10.6, -15.49, "Garden"],
  [-43.25, -10.88, -18.83, 10.32, "Market"],
  [-66.13, -15.76, -43.25, 29.3, "Defender start"],
  [19.39, -25.95, 30.69, -18, "Mid top"],
  [6.42, -35.99, 28.32, -24, "A lobby"],
  [30.41, -25.95, 66.13, 28.46, "Attacker start"],
  [-2.37, 21.62, 51.06, 42.97, "B lobby"],
  [-9.91, -63.06, 29.85, -23.3, "A main"],
  [-20.37, 15.07, -2.23, 44.36, "B main"],
  [-18.97, -11.44, -9.21, 11.58, "Mid bottom"],
  [-10.6, -12.83, 27.06, 23.44, "Courtyard"],
];
