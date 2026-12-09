import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

interface StreamlineCountdownProps {
  title: string;
  text: string;
  buttonText?: string;
  buttonHref?: string;
  backgroundImage?: string;
  blocks?: 2 | 3;
  pageWidth?: boolean;
  background?: string;
  overlay?: string;
}

const pad = (value: number) => String(Math.max(0, value)).padStart(2, '0');

export const StreamlineCountdown: React.FC<StreamlineCountdownProps> = ({
  title,
  text,
  buttonText,
  buttonHref = '/shop',
  backgroundImage,
  blocks = 2,
  pageWidth = false,
  background = '#222828',
  overlay = 'rgba(0, 0, 0, 0.62)',
}) => {
  const target = useMemo(() => Date.now() + 47 * 60 * 60 * 1000 + 59 * 60 * 1000, []);
  const [remaining, setRemaining] = useState(() => Math.max(0, target - Date.now()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemaining(Math.max(0, target - Date.now()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [target]);

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const entries = [
    { value: pad(days), label: 'DAYS' },
    { value: pad(hours), label: 'HOURS' },
    { value: pad(minutes), label: 'MINUTES' },
    { value: pad(seconds), label: 'SECONDS' },
  ];

  return (
    <div
      className={`countdown-wrapper${pageWidth ? ' page-width' : ''} countdown-layout--banner countdown-blocks--${blocks}${backgroundImage ? ' countdown__background-image--true' : ' countdown__background-image--false'}`}
      style={
        {
          '--countdown-text-color': '#ffffff',
          '--countdown-background-color': background,
          '--accent-color': '#FFF',
        } as React.CSSProperties
      }
    >
      <div className="countdown__content">
        {backgroundImage ? (
          <div className="countdown__background-image-wrapper">
            <img className="countdown__background-image image-element" src={backgroundImage} alt="" loading="lazy" />
            <div className="countdown__overlay" style={{ '--countdown-overlay-rgba': overlay } as React.CSSProperties} />
          </div>
        ) : null}

        <div className="countdown__block countdown__block--content">
          <div className="countdown__text-wrapper countdown__text-wrapper--content-alignment-left">
            <div className="countdown__heading">
              <h2 className="h2">{title}</h2>
            </div>
            <div className="countdown__richtext">
              <p>{text}</p>
            </div>
            {buttonText && blocks === 2 ? (
              <div className="countdown__block countdown__block--button button-block-active">
                <Link className="countdown__button btn btn--solid" to={buttonHref}>
                  {buttonText}
                </Link>
              </div>
            ) : null}
          </div>
        </div>

        <div className="countdown__block countdown__block--timer">
          <div className="countdown__display countdown__display--visible countdown__display--loaded">
            {entries.map((entry) => (
              <div key={entry.label} className="countdown__display-block">
                <h2>{entry.value}</h2>
                <span>{entry.label}</span>
              </div>
            ))}
          </div>
        </div>

        {buttonText && blocks === 3 ? (
          <div className="countdown__block countdown__block--button button-block-active">
            <Link className="countdown__button btn btn--solid" to={buttonHref}>
              {buttonText}
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default StreamlineCountdown;
