import { COMMAND } from '../ui/project.ts'

export const Command = ({ text = COMMAND, id }: { text?: string; id?: string }) => (
  <div class="command" id={id}>
    <code>{text}</code>
    <button>
      <span role="status">Copy</span>
    </button>
  </div>
)
