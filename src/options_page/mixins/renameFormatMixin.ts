interface RenameFormatData {
  /** The cursor's position in the rename format field. */
  inputPos: number;
  renameFormat: string;
}

interface RenameFormatMethods {
  setInputCursor(input: HTMLInputElement, holder: string): void;
  updateInputPos(event: Event): void;
  updateFormat(holder: string): void;
}

export default {
  data(): RenameFormatData {
    return {
      inputPos: 0,
      renameFormat: ''
    };
  },

  methods: {
    setInputCursor: function (input, holder) {
      var self = this;
      var pos = this.inputPos + holder.length;

      setTimeout(function () {
        input.focus();
        input.setSelectionRange(pos, pos);
        self.inputPos = pos;
      });
    },

    updateInputPos: function (event) {
      // Vuetify binds click and keyup to the field's wrapper, so a click beside the text targets a div.
      if (typeof (event.target as HTMLInputElement).selectionStart === 'number') {
        this.inputPos = (event.target as HTMLInputElement).selectionStart!;
      }
    },

    updateFormat: function (holder) {
      this.renameFormat = this.renameFormat.slice(0, this.inputPos) + holder + this.renameFormat.slice(this.inputPos);
    }
  } satisfies RenameFormatMethods & ThisType<RenameFormatData & RenameFormatMethods>
};
