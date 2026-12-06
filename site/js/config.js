// Site branding. Change these values to rebrand the dashboard.
//
// The CCCTU seal is the union's emblem and is NOT covered by the project's
// open licenses (see brand/README.md). It is used pending approval by the
// Local 1600 executive board. To remove or replace it, change `logo` below:
// set it to null to show no image, or point `src` at a different file.
window.SITE_CONFIG = {
  title: "Community College Salary Dashboard",
  org: "Cook County College Teachers Union · AFT-IFT Local 1600",
  logo: {
    src: "brand/seal.png",
    alt: "Cook County College Teachers Union, AFT Local 1600, AFL-CIO seal",
  },
  notice:
    "Compiled from public records (ICCB, BLS). Figures may contain errors and are not an official statement of CCCTU Local 1600, IFT or any college. Check the linked source before relying on a figure.",
  repo: "https://github.com/troyaswanson/comcollegesalarydashboard",
  // Prefilled GitHub issue for corrections.
  reportError:
    "https://github.com/troyaswanson/comcollegesalarydashboard/issues/new?template=correction.yml",
};
