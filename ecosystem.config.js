module.exports = {
  apps: [
    {
      name: "uveraa",
      script: "node_modules/.bin/next",
      args: "start",
      instances: 2,
      exec_mode: "cluster",
    },
  ],
};
