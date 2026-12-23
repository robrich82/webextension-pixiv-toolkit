<template>
  <v-container>
    <sponsors-card></sponsors-card>
  </v-container>
</template>

<script lang="ts">
import SponsorsCard from '@/options_page/components/SponsorsCard.vue';
import { defineComponent } from 'vue';

export default defineComponent({
  components: {
    'sponsors-card': SponsorsCard
  }
});
</script>
