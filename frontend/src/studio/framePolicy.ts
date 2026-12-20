// The visible preview, public site and temporary validation frame all run
// on opaque origins. Do not grant same-origin access to project code.
export const framePolicy = {
  sandbox: "allow-scripts",
  referrerPolicy: "no-referrer",
  allow: "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'",
} as const;
