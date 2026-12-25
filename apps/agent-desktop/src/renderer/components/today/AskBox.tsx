import React, { useRef, useState } from 'react';
import { ArrowUp, ChevronDown } from 'lucide-react';
import type { AgentRecord } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { getStartersForAgent } from '@/components/chat/roleStarters';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { agentTitle } from '@/lib/agentPresentation';

/** Ask any agent from the first screen: pick one, write, and its conversation opens already working. */
export const AskBox: React.FC<{ agents: AgentRecord[]; agentId: string; onAsk: (agentId: string, text: string) => void }> = ({ agents, agentId, onAsk }) => {
  const [chosenId, setChosenId] = useState(agentId);
  const [text, setText] = useState('');
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const agent = agents.find((item) => item.id === chosenId) ?? agents[0];
  const { name } = agentTitle(agent);
  const ready = Boolean(text.trim());
  const send = () => ready && onAsk(agent.id, text.trim());

  return (
    <div>
      <div className="rounded-2xl border border-border bg-surface transition-colors focus-within:border-petrol/60">
        <textarea
          ref={fieldRef}
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }}
          placeholder={`اسأل ${name}…`}
          aria-label={`اسأل ${name}`}
          className="block max-h-44 min-h-[72px] w-full resize-none bg-transparent px-4 pt-3.5 text-[15px] leading-relaxed text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-2 p-2">
          <DropdownMenu dir="rtl">
            <DropdownMenuTrigger
              aria-label={`الوكيل: ${name}`}
              className="flex h-9 items-center gap-2 rounded-lg pe-2.5 ps-1.5 text-sm font-medium text-foreground transition-colors cursor-pointer hover:bg-surface-hover data-[state=open]:bg-surface-hover"
            >
              <AgentFace agent={agent} size={24} />
              {name}
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-[50vh] w-64">
              <DropdownMenuRadioGroup value={agent.id} onValueChange={setChosenId}>
                {agents.map((item) => (
                  <DropdownMenuRadioItem key={item.id} value={item.id}>
                    <AgentFace agent={item} size={26} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{agentTitle(item).name}</span>
                      <span className="block truncate text-[13px] text-muted-foreground">{agentTitle(item).job}</span>
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            onClick={send}
            disabled={!ready}
            aria-label="إرسال"
            className="ms-auto inline-flex size-9 items-center justify-center rounded-full bg-petrol text-on-petrol transition-[background-color,transform] cursor-pointer hover:bg-petrol-hover active:scale-[0.95] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
          >
            <ArrowUp className="size-5" />
          </button>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {getStartersForAgent(agent.role, 'manager')
          .slice(0, 3)
          .map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => {
                setText(starter);
                fieldRef.current?.focus();
              }}
              className="max-w-full truncate rounded-lg border border-border/70 px-3 py-1.5 text-[13px] text-muted-foreground transition-colors cursor-pointer hover:border-petrol/40 hover:text-foreground"
            >
              {starter}
            </button>
          ))}
      </div>
    </div>
  );
};
