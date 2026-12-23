<template>
  <v-card>
    <v-card-text>
      <p style="font-size: 14px">{{ tl('sponsor_update_periodically') }} ~ヾ(＾∇＾)</p>
      <p style="font-size: 14px" v-if="sponsors === null">Loading sponsors...</p>
      <ul v-else-if="sponsors.length > 0">
        <li v-for="(sponsor, i) in sponsors" :key="i" :class="'sponsor sponsor__level-' + sponsor.level">
          <span class="sponser__glitter-container"></span>
          <span class="sponser__name">{{ sponsor.name }}</span>
        </li>
      </ul>
      <p class="no-sponsor" v-else>{{ tl('sponsor_very_first') }} ~ヾ(＾∇＾)</p>
    </v-card-text>
  </v-card>
</template>

<script lang="ts">
import { defineComponent } from 'vue';

/** An entry of the repo's `sponsors.json`, as it is on GitHub: only checked to be in a list. */
interface Sponsor {
  name: string;
  level: number;
}

export default defineComponent({
  data() {
    return {
      /** Null until the list has loaded, or failed to. */
      sponsors: null as Sponsor[] | null
    };
  },

  mounted() {
    let sponsorsUrl =
        'https://raw.githubusercontent.com/leoding86/webextension-pixiv-toolkit/master/src/statics/sponsors.json',
      xhr = new XMLHttpRequest();

    xhr.open('get', sponsorsUrl);

    xhr.onload = () => {
      let sponsors = null;

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          sponsors = JSON.parse(xhr.responseText);
        } catch (e) {}
      }

      this.sponsors =
        Object.prototype.toString.call(sponsors) === '[object Array]' && sponsors.length > 0 ? sponsors : [];
    };

    xhr.onerror = () => {
      this.sponsors = [];
    };

    xhr.send();
  }
});
</script>

<style lang="scss" scoped>
p.no-sponsor {
  font-size: 16px;
  margin-bottom: 0;
}

ul {
  list-style: none;
  padding-left: 0;

  li {
    display: inline-block;
    margin-bottom: 10px;
    font-size: 16px;
  }
}

$text-color: #ffed21;
$text-shadow: 2px 2px 0 #df7c11;

.sponsor {
  display: inline-block;
  font-size: 16px;
  border: 1px solid #ccc;
  padding: 5px 15px;
  margin-right: 10px;
  border-radius: 100px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 3px 3px 0px #ccc;

  .sponser__name {
    position: relative;
  }
}

.sponsor__level-1 {
  font-weight: 300;
}

.sponsor__level-2 {
  font-weight: 1000;
  background: #585c56;
  color: $text-color;
  text-shadow: $text-shadow;
}

.sponsor__level-3 {
  position: relative;
  font-weight: 1000;
  background: #585c56;
  color: $text-color;
  text-shadow: $text-shadow;

  .sponser__glitter-container {
    display: block;
    position: absolute;
    top: -20%;
    left: -10%;
    width: 120%;
    height: 140%;
    background: url(../assets/glitter.gif) 0 -10px;
  }
}
</style>
