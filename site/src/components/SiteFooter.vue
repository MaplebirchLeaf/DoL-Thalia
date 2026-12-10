<script setup lang="ts">
defineProps<{
  footer: string;
}>();
const copyrightYear = new Date().getFullYear();
</script>

<template>
  <footer class="site-footer">
    <span>&copy; {{ copyrightYear }}</span>
    <span>{{ footer }}</span>
  </footer>
</template>
