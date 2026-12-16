<template>
  <section class="ui-site-disclaimer" aria-label="素材声明">
    <p>
      本网站为非官方、非商业的个人研究与交流项目，不拥有所展示素材的版权。
      相关版权归其合法权利人所有，包括但不限于 Sega、Colorful Palette、Crypton 等。
    </p>
    <p>
      如有版权或使用问题，请通过
      <a
        :href="PROJECT_GITHUB_ISSUES_URL"
        target="_blank"
        rel="noopener noreferrer"
      >
        GitHub Issues
      </a>
      联系维护者处理。
    </p>
  </section>
</template>

<script setup>
import { PROJECT_GITHUB_ISSUES_URL } from '../../ui/siteLinks.js';
</script>
