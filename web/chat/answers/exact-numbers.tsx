import { count } from '../../../src/shared/format.ts'

type ExactNumbersProps = {
  columns: string[]
  rows: [name: string, ...cells: (string | number)[]][]
}

export const ExactNumbers = ({ columns, rows }: ExactNumbersProps) => (
  <table class="figures">
    <thead>
      <tr>
        {columns.map((column) => (
          <th key={column} scope="col">
            {column}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map(([name, ...cells]) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          {cells.map((cell, i) => (
            <td key={columns[i + 1]}>{typeof cell === 'number' ? count(cell) : cell}</td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
)
