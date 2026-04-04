export const SITE = {
  website: "https://harrylinner.top", // replace this with your deployed domain
  author: "Harry Linner",
  profile: "",
  desc: "一个神奇小网站",
  title: "神奇妙妙屋",
  ogImage: "pic_to_show.jpg",
  lightAndDarkMode: true,
  postPerIndex: 5,
  postPerPage: 5,
  scheduledPostMargin: 15 * 60 * 1000, // 15 minutes
  showArchives: true,
  showBackButton: true, // show back button in post detail
  editPost: {
    enabled: false,
    text: "提交修改建议",
    url: "https://github.com/Harry-Linner/my-web-of-astro/edit/main",// wait to be change
  },
  dynamicOgImage: true,
  dir: "ltr", // "rtl" | "auto"
  lang: "zh-CN", // html lang code. Set this empty and default will be "en"
  timezone: "Asia/Chongqing", // Default global timezone (IANA format) https://en.wikipedia.org/wiki/List_of_tz_database_time_zones
} as const;
