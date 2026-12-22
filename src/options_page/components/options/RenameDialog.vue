<template>
  <v-dialog v-model="showDialog" max-width="560">
    <v-card>
      <v-card-text>
        <h2>{{ title }}</h2>
        <div class="section-block">
          <h3>{{ tl('quick_picks') }}</h3>
          <v-btn
            size="small"
            v-for="meta in metas"
            :key="meta.holder"
            :ripple="false"
            color="info"
            @click="pickMeta(meta)"
            >{{ meta.title }}</v-btn
          >
        </div>
        <div class="section-block">
          <h3>{{ tl('rename_format') }}</h3>
          <v-text-field
            class="v-input-first"
            ref="renameInput"
            v-model="renameFormat"
            @blur="updateRenameFormat"
            placeholder="Not set"
            :hint="hint"
            :persistent-hint="true"
            @focus="updateInputPos"
            @keyup="updateInputPos"
            @click="updateInputPos"
          ></v-text-field>
        </div>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script lang="ts">
import renameFormatMixin from '@@/mixins/renameFormatMixin';
import { defineComponent } from 'vue';
import type { ComponentPublicInstance, PropType } from 'vue';
import type { RenameMeta } from '@@/components/options/renameMeta';

export default defineComponent({
  name: 'rename-dialog',

  mixins: [renameFormatMixin],

  props: {
    modelValue: {
      required: false,
      type: String,
      default: ''
    },

    defaultValue: {
      required: false,
      type: String,
      default: ''
    },

    title: {
      required: true,
      type: String,
      default: 'Rename'
    },

    metas: {
      required: true,
      type: Array as PropType<RenameMeta[]>,
      default: []
    },

    hint: {
      required: false,
      type: String,
      default: null
    },

    show: {
      required: false,
      type: Boolean,
      default: false
    }
  },

  emits: {
    'update:modelValue': (renameFormat: string) => true,
    'update:show': (show: boolean) => true
  },

  data() {
    return {
      showDialog: false,
      saveTimeout: null
    };
  },

  watch: {
    modelValue(val: string) {
      this.renameFormat = val;
    },

    show(val: boolean) {
      this.showDialog = val;
    },

    showDialog(val: boolean) {
      this.$emit('update:show', val);
    }
  },

  created() {
    this.renameFormat = this.modelValue;
  },

  methods: {
    pickMeta: function (meta: RenameMeta) {
      this.updateFormat(meta.holder);
      this.setInputCursor(
        ((this.$refs.renameInput as ComponentPublicInstance).$el as HTMLElement).querySelector('input')!,
        meta.holder
      );
    },

    updateRenameFormat() {
      if (this.renameFormat === '') {
        this.renameFormat = this.defaultValue;
      }

      this.$emit('update:modelValue', this.renameFormat);
    }
  }
});
</script>

<!-- Add "scoped" attribute to limit CSS to this component only -->
<style scoped>
button {
  margin-left: 0;
  margin-right: 16px;
}
h3 {
  font-size: 1.2em;
  padding: 10px 0;
}
.v-input-first {
  margin-top: 0;
}
</style>
